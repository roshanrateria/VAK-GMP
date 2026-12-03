"""Generate realistic GMP SOP corpus (.txt + .pdf) in backend/sop_corpus/ for local & Vertex AI Search."""

from pathlib import Path
from fpdf import FPDF

CORPUS_DIR = Path(__file__).resolve().parent.parent / "sop_corpus"

DOCUMENTS = [
    {
        "stem": "SOP-CLN-204_Rev4_ACTIVE",
        "title": "SOP-CLN-204 (Revision 4) - ACTIVE",
        "effective_date": "2026-01-15",
        "status": "ACTIVE",
        "subtitle": "Cleanroom Suite 04 Grade B Differential Pressure & Environmental Control",
        "body": (
            "DOCUMENT ID: SOP-CLN-204 | REVISION: Rev.4 | STATUS: ACTIVE\n"
            "EFFECTIVE DATE: 2026-01-15 | SUPERSEDES: SOP-CLN-204 Rev.3\n"
            "REGULATION: Revised Schedule M, Part I, Clause 11.4 & 21 CFR 211.194 & EU GMP Annex 1\n\n"
            "1. PURPOSE & SCOPE:\n"
            "Applies to Sterile/Grade B Dispensing Suite 04 (OPC-UA Node ns=2;s=Suite04.DiffPressurePa).\n\n"
            "2. MANDATORY ACCEPTANCE LIMITS:\n"
            "- Cleanroom Suite 04 Grade B differential cascade pressure MUST remain >= 15.0 Pa at all times.\n"
            "- Operating Temperature: 18.0 C to 23.0 C (Nominal 20.4 C). Relative Humidity <= 55% RH.\n\n"
            "3. HARD-STOP INTERLOCK & DEVIATION RULE:\n"
            "- Any pressure reading below 15.0 Pa (< 15.0 Pa) is an Out-of-Specification (OOS) breach.\n"
            "- Dispensing and eBMR writes MUST halt immediately under QA_HOLD, logging a Deviation Report under Revised Schedule M Part I Clause 11.4 and 21 CFR 211.194.\n"
            "- Legacy threshold (10.0 Pa from Rev.3) is OBSOLETE and strictly prohibited.\n"
        ),
    },
    {
        "stem": "SOP-CLN-204_Rev3_OBSOLETE",
        "title": "SOP-CLN-204 (Revision 3) - SUPERSEDED / DO NOT USE",
        "effective_date": "2025-06-01",
        "status": "OBSOLETE",
        "subtitle": "ARCHIVED CLEANROOM CASCADE STANDARD (SUPERSEDED BY REV.4)",
        "body": (
            "DOCUMENT ID: SOP-CLN-204 | REVISION: Rev.3 | STATUS: OBSOLETE_REJECTED / SUPERSEDED\n"
            "EFFECTIVE DATE: 2025-06-01 | SUPERSEDED ON: 2026-01-15 BY SOP-CLN-204 Rev.4\n"
            "WARNING: SUPERSEDED / DO NOT USE IN PRODUCTION OR COMPLIANCE DECISIONS.\n\n"
            "1. HISTORICAL THRESHOLD (RETIRED):\n"
            "- Previous Grade B suite minimum cascade differential pressure threshold was 10.0 Pa.\n\n"
            "2. RETIREMENT NOTICE:\n"
            "- Replaced by SOP-CLN-204 Rev.4 requiring >= 15.0 Pa minimum cascade pressure.\n"
            "- Retrieval pipelines MUST reject Rev.3 and enforce Rev.4 >= 15.0 Pa.\n"
        ),
    },
    {
        "stem": "MFR-B409_Paracetamol_500mg",
        "title": "MFR-B409 / SOP-DISP-108 (Rev.6) - MASTER FORMULA RECORD",
        "effective_date": "2026-02-01",
        "status": "ACTIVE",
        "subtitle": "Batch B-409: Paracetamol IP 500mg Tablet Core Dispensing & ALCOA+ Sign-Off",
        "body": (
            "DOCUMENT ID: MFR-B409 / SOP-DISP-108 / SOP-QA-019 | STATUS: ACTIVE\n"
            "EFFECTIVE DATE: 2026-02-01 | BATCH: B-409 (Paracetamol IP 500mg, Suite 04 Grade B)\n"
            "REGULATION: Revised Schedule M, Part I / 21 CFR 211.101 & 21 CFR Part 11\n\n"
            "1. DISPENSING BILL OF MATERIALS & TOLERANCES:\n"
            "- Step 01: Line Clearance & Environmental Baseline (>= 15.0 Pa Grade B).\n"
            "- Step 02: API Paracetamol IP Micronized | Target: 12.40 +/- 0.05 kg (Lot P-882 RELEASED).\n"
            "- Step 03: Excipient Magnesium Stearate NF | Target: 0.45 +/- 0.01 kg (Quarantined Lot M-104 BLOCKED; QA-approved replacement Lot M-112 RELEASED).\n"
            "- Step 04: Granulation & Yield Sign-Off | Target: 12.85 kg +/- 1.0%.\n\n"
            "2. ALCOA+ & 21 CFR PART 11 READ-BACK / DUAL-WITNESS CONTROLS:\n"
            "- Quarantined or expired lots MUST trigger immediate deterministic Policy Gateway hard stop and QA_HOLD.\n"
            "- Every eBMR step MUST pass mandatory spoken read-back staging prior to SHA-256 hash-chain sealing.\n"
            "- OOS clearance requires 21 CFR Part 11 QA Manager re-authentication (PIN) and Ed25519 Dual-Witness electronic signature.\n"
        ),
    },
]


def _render_pdf(doc: dict[str, str], pdf_path: Path) -> None:
    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()
    pdf.set_font("Helvetica", "B", 14)
    pdf.multi_cell(pdf.epw, 8, doc["title"], new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Helvetica", "B", 10)
    pdf.multi_cell(pdf.epw, 6, doc["subtitle"], new_x="LMARGIN", new_y="NEXT")
    pdf.ln(3)
    pdf.set_font("Helvetica", "", 10)
    for line in doc["body"].splitlines():
        pdf.set_x(pdf.l_margin)
        pdf.multi_cell(pdf.epw, 5.5, line if line.strip() else " ", new_x="LMARGIN", new_y="NEXT")
    pdf.output(str(pdf_path))


def main() -> None:
    CORPUS_DIR.mkdir(parents=True, exist_ok=True)
    for doc in DOCUMENTS:
        txt_path = CORPUS_DIR / f"{doc['stem']}.txt"
        pdf_path = CORPUS_DIR / f"{doc['stem']}.pdf"
        txt_path.write_text(f"{doc['title']}\n{doc['subtitle']}\n\n{doc['body']}", encoding="utf-8")
        _render_pdf(doc, pdf_path)
        print(f"Generated {txt_path.name} + {pdf_path.name}")


if __name__ == "__main__":
    main()
