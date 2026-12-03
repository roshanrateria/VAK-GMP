"""Upload generated GMP SOP PDFs in backend/sop_corpus/ to Google Cloud Storage for Vertex AI Search."""

import argparse
from pathlib import Path
import subprocess
import sys


CORPUS_DIR = Path(__file__).resolve().parent.parent / "sop_corpus"


def main() -> int:
    parser = argparse.ArgumentParser(description="Upload VAK-GMP SOP PDFs to GCS bucket")
    parser.add_argument("--bucket", required=True, help="Target GCS bucket URI, e.g. gs://vak-gmp-sops")
    args = parser.parse_args()

    bucket_uri = args.bucket.rstrip("/")
    pdfs = sorted(CORPUS_DIR.glob("*.pdf"))
    if not pdfs:
        print("No SOP PDFs found. Run backend/scripts/generate_sop_corpus.py first.", file=sys.stderr)
        return 1

    for pdf in pdfs:
        dest = f"{bucket_uri}/{pdf.name}"
        print(f"Uploading {pdf.name} -> {dest}")
        res = subprocess.run(["gcloud", "storage", "cp", str(pdf), dest], check=False)
        if res.returncode != 0:
            return res.returncode

    print("Uploaded all SOP PDFs cleanly. Import gs:// URI in Vertex AI Search datastore.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
