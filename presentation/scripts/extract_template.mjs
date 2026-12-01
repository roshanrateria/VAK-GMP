import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const PRES_DIR = path.resolve(process.cwd(), "presentation");
const TEMPLATE_PPTX = path.join(
  PRES_DIR,
  "[PUB] Built With Gemini _ Idea Submission Template.pptx"
);
const OUT_DIR = path.join(PRES_DIR, "assets", "template");
fs.mkdirSync(OUT_DIR, { recursive: true });

const SLIDE_W_IN = 13.333;
const SLIDE_H_IN = 7.5;

function findCachedChromium() {
  const localAppData = process.env.LOCALAPPDATA || "";
  const msPlaywrightDir = path.join(localAppData, "ms-playwright");
  if (!fs.existsSync(msPlaywrightDir)) return undefined;
  const dirs = fs
    .readdirSync(msPlaywrightDir)
    .filter((d) => d.startsWith("chromium-"))
    .sort()
    .reverse();
  for (const dir of dirs) {
    for (const sub of ["chrome-win64", "chrome-win"]) {
      const p = path.join(msPlaywrightDir, dir, sub, "chrome.exe");
      if (fs.existsSync(p)) return p;
    }
  }
  return undefined;
}

function extractRawMedia() {
  const tmpDir = path.join(OUT_DIR, "_unzipped");
  if (fs.existsSync(tmpDir)) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  const psCmd = `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('${TEMPLATE_PPTX.replace(/'/g, "''")}', '${tmpDir.replace(/'/g, "''")}')`;
  execFileSync("powershell", ["-NoProfile", "-Command", psCmd], { stdio: "inherit" });

  fs.copyFileSync(
    path.join(tmpDir, "ppt", "media", "image1.png"),
    path.join(OUT_DIR, "_raw_header_footer.png")
  );
  fs.copyFileSync(
    path.join(tmpDir, "ppt", "media", "image2.png"),
    path.join(OUT_DIR, "_raw_slide1.png")
  );
  fs.copyFileSync(
    path.join(tmpDir, "ppt", "media", "image3.png"),
    path.join(OUT_DIR, "slide12_thankyou.png")
  );
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

async function analyzeAndCrop(page, srcPath, outCrops) {
  const b64 = fs.readFileSync(srcPath).toString("base64");
  const dataUrl = `data:image/png;base64,${b64}`;

  const result = await page.evaluate(async ({ url, crops }) => {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = url;
    });
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, w, h).data;

    const bands = [];
    let inBand = false;
    let start = 0;
    for (let y = 0; y < h; y++) {
      let active = false;
      for (let x = 0; x < w; x += 4) {
        const idx = (y * w + x) * 4;
        if (data[idx] < 246 || data[idx + 1] < 246 || data[idx + 2] < 246) {
          active = true;
          break;
        }
      }
      if (active && !inBand) {
        inBand = true;
        start = y;
      } else if (!active && inBand) {
        inBand = false;
        bands.push([start, y - 1]);
      }
    }
    if (inBand) bands.push([start, h - 1]);

    const outputs = {};
    for (const crop of crops) {
      const [y0, y1] = crop.resolve(bands, w, h);
      const ch = Math.max(1, y1 - y0 + 1);
      const outC = document.createElement("canvas");
      outC.width = w;
      outC.height = ch;
      outC.getContext("2d").drawImage(c, 0, y0, w, ch, 0, 0, w, ch);
      outputs[crop.name] = {
        y0,
        y1,
        w,
        h: ch,
        dataUrl: outC.toDataURL("image/png"),
      };
    }
    return { w, h, bands, outputs };
  }, {
    url: dataUrl,
    crops: [],
  });
  return result;
}

async function main() {
  extractRawMedia();
  const executablePath = findCachedChromium();
  const browser = await chromium.launch({ headless: true, executablePath });
  try {
    const page = await browser.newPage();

    const cropFromImage = async (srcPath, spec) => {
      const b64 = fs.readFileSync(srcPath).toString("base64");
      const dataUrl = `data:image/png;base64,${b64}`;
      return await page.evaluate(
        async ({ url, mode }) => {
          const img = new Image();
          await new Promise((resolve, reject) => {
            img.onload = resolve;
            img.onerror = reject;
            img.src = url;
          });
          const w = img.naturalWidth;
          const h = img.naturalHeight;
          const c = document.createElement("canvas");
          c.width = w;
          c.height = h;
          const ctx = c.getContext("2d");
          ctx.drawImage(img, 0, 0);
          const data = ctx.getImageData(0, 0, w, h).data;

          const bands = [];
          let inBand = false;
          let start = 0;
          for (let y = 0; y < h; y++) {
            let active = false;
            for (let x = 0; x < w; x += 4) {
              const idx = (y * w + x) * 4;
              if (data[idx] < 246 || data[idx + 1] < 246 || data[idx + 2] < 246) {
                active = true;
                break;
              }
            }
            if (active && !inBand) {
              inBand = true;
              start = y;
            } else if (!active && inBand) {
              inBand = false;
              bands.push([start, y - 1]);
            }
          }
          if (inBand) bands.push([start, h - 1]);

          const slices = {};
          const saveSlice = (name, y0, y1) => {
            const ch = Math.max(1, y1 - y0 + 1);
            const oc = document.createElement("canvas");
            oc.width = w;
            oc.height = ch;
            oc.getContext("2d").drawImage(c, 0, y0, w, ch, 0, 0, w, ch);
            slices[name] = {
              y0,
              y1,
              w,
              h: ch,
              b64: oc.toDataURL("image/png").replace(/^data:image\/png;base64,/, ""),
            };
          };

          if (mode === "slide1") {
            const topBands = bands.filter((b) => b[0] < Math.floor(h * 0.65));
            const heroBottom = Math.min(
              h - 1,
              (topBands.length ? Math.max(...topBands.map((b) => b[1])) : Math.floor(h * 0.56)) + 8
            );
            saveSlice("slide1_hero.png", 0, heroBottom);
          } else {
            const topHf = bands.filter((b) => b[0] < Math.floor(h * 0.25));
            const botHf = bands.filter((b) => b[0] > Math.floor(h * 0.75));
            const headerBottom = Math.min(
              h - 1,
              (topHf.length ? Math.max(...topHf.map((b) => b[1])) : Math.floor(h * 0.105)) + 6
            );
            const footerTop = Math.max(
              0,
              (botHf.length ? Math.min(...botHf.map((b) => b[0])) : Math.floor(h * 0.96)) - 4
            );
            saveSlice("header_bar.png", 0, headerBottom);
            saveSlice("footer_bar.png", footerTop, h - 1);
          }
          return { w, h, bands, slices };
        },
        { url: dataUrl, mode: spec }
      );
    };

    const s1 = await cropFromImage(path.join(OUT_DIR, "_raw_slide1.png"), "slide1");
    const hf = await cropFromImage(path.join(OUT_DIR, "_raw_header_footer.png"), "hf");

    for (const [name, obj] of Object.entries({ ...s1.slices, ...hf.slices })) {
      fs.writeFileSync(path.join(OUT_DIR, name), Buffer.from(obj.b64, "base64"));
    }

    const hero = s1.slices["slide1_hero.png"];
    const header = hf.slices["header_bar.png"];
    const footer = hf.slices["footer_bar.png"];

    const metrics = {
      sourceWidthPx: s1.w,
      sourceHeightPx: s1.h,
      slideWIn: SLIDE_W_IN,
      slideHIn: SLIDE_H_IN,
      slide1HeroPx: [hero.w, hero.h],
      slide1HeroHIn: Number(((hero.h / s1.h) * SLIDE_H_IN).toFixed(4)),
      headerPx: [header.w, header.h],
      headerHIn: Number(((header.h / s1.h) * SLIDE_H_IN).toFixed(4)),
      footerStartPx: footer.y0,
      footerHIn: Number(((footer.h / s1.h) * SLIDE_H_IN).toFixed(4)),
      footerYIn: Number(((footer.y0 / s1.h) * SLIDE_H_IN).toFixed(4)),
    };

    fs.writeFileSync(path.join(OUT_DIR, "metrics.json"), JSON.stringify(metrics, null, 2));
    console.log("Extracted template chrome cleanly:");
    console.log(JSON.stringify(metrics, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
