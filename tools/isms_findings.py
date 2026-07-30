#!/usr/bin/env python3
"""Evidence-bearing findings report over the controlled ISMS library.

WHY THIS REPLACES THE EARLIER ANALYSIS
The first pass reported findings that had to be corrected: dangling form
references that all existed (the parser only read .docx while most forms are
.xlsx), duplicate documents that were the recert submission pack doing its job,
and an approval gap reported as 15 of 16 when it is 31 of 32 - because the
parser knew the policy template and not the procedure one.

Every finding here therefore carries its file, its location and the actual text.
Nothing is asserted that is not quoted from source, and the report states what
could NOT be determined rather than leaving it implied.

TWO TEMPLATES, NOT ONE
  Policies   Reference Number / Version / Version Date / Classification,
             then Prepared By | Reviewed By | Approved By x Responsibility, Signature
  Procedures Activity | Role | Date | Signature,
             with rows Preparation | Review | Approval

Reading only the first is what produced the wrong approval figure.

Usage:
  python tools/isms_findings.py --src "C:/ISO27001-ISMS" --out findings.md
"""

import argparse
import hashlib
import os
import re
import sys
import zipfile
from collections import defaultdict

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

# The governing set. The recert submission pack is a compiled copy of documents
# counted elsewhere; including it double-counts every finding and previously
# made legitimate copies look like duplicates.
GOVERNING = ("01-Policies", "02-Procedures")
CLAUSE_SECTIONS = re.compile(r"^(0[5-9]|1[0-2])-")
EXCLUDE = re.compile(r"^(03-Report|04-ISO27001_2022_Recert_SubmissionPack|General)")

ORG_CURRENT = "GagaMuller"
ORG_FORMER = "Nalitec"


def packages(src):
    """(relpath, abspath) for every readable OOXML package, newest lock files skipped."""
    out = []
    for root, _d, names in os.walk(src):
        for n in sorted(names):
            if n.startswith("~$") or not n.lower().endswith((".docx", ".xlsx")):
                continue
            p = os.path.join(root, n)
            rel = os.path.relpath(p, src).replace(os.sep, "/")
            out.append((rel, p))
    return sorted(out)


def read_part(path, part):
    try:
        with zipfile.ZipFile(path) as z:
            return z.read(part).decode("utf-8", "replace")
    except Exception:
        return None


def plain(xml):
    """Visible text, paragraph-separated, entities decoded, BOM stripped."""
    if xml is None:
        return ""
    t = re.sub(r"</w:p>", "\n", xml)
    t = re.sub(r"<[^>]+>", "", t)
    for a, b in (("&amp;", "&"), ("&lt;", "<"), ("&gt;", ">"), ("&quot;", '"'), ("&apos;", "'")):
        t = t.replace(a, b)
    return t.replace("\ufeff", "")


def tables(xml):
    """[[cell, ...], ...] for every row in the document, entities decoded."""
    if xml is None:
        return []
    rows = []
    for r in re.findall(r"<w:tr[ >].*?</w:tr>", xml, re.S):
        cells = []
        for c in re.findall(r"<w:tc[ >].*?</w:tc>", r, re.S):
            cells.append(plain(c).replace("\n", " ").strip())
        rows.append(cells)
    return rows


class Finding:
    def __init__(self, severity, kind, statement, evidence):
        self.severity = severity        # high | medium | low
        self.kind = kind
        self.statement = statement
        self.evidence = evidence        # [(file, location, quoted text)]

    def md(self):
        L = ["**%s**" % self.statement, ""]
        for f, loc, txt in self.evidence[:8]:
            L.append("- `%s` — %s" % (f, loc))
            if txt:
                L.append("  > %s" % txt.replace("\n", " ")[:300])
        if len(self.evidence) > 8:
            L.append("- _...and %d more_" % (len(self.evidence) - 8))
        return "\n".join(L)


# ── checks ───────────────────────────────────────────────────────────────────

def check_organisation(docs):
    former, current, both = [], [], []
    for rel, path, xml in docs:
        text = plain(xml)
        has_former = ORG_FORMER in text
        has_current = ORG_CURRENT in text
        if has_former and has_current:
            both.append((rel, path, text))
        elif has_former:
            former.append((rel, path, text))
        elif has_current:
            current.append((rel, path, text))

    out = []
    if former:
        ev = []
        for rel, _p, text in former:
            m = re.search(r"[^.\n]*" + ORG_FORMER + r"[^.\n]*\.", text)
            ev.append((rel, "%d occurrence(s)" % text.count(ORG_FORMER),
                       m.group(0).strip() if m else ""))
        out.append(Finding("high", "organisation-name",
                           "%d document(s) in scope name %s rather than %s."
                           % (len(former), ORG_FORMER, ORG_CURRENT), ev))
    if both:
        ev = [(rel, "names both organisations", "") for rel, _p, _t in both]
        out.append(Finding("high", "organisation-name",
                           "%d document(s) name both organisations." % len(both), ev))
    return out, {"former": len(former), "current": len(current), "both": len(both)}


APPROVAL_ROW = re.compile(r"^(approved\s*by|approval)\s*:?\s*$", re.I)
PREP_ROW = re.compile(r"^(prepared\s*by|preparation)\s*:?\s*$", re.I)
REVIEW_ROW = re.compile(r"^(reviewed\s*by|review)\s*:?\s*$", re.I)


# Column headings that appear in an approval table. A row whose remaining cells
# are only these is the header, not a signature.
#
# This matters because the POLICY template's table opens with
#     Approval | Responsibility | Signature
# and only later carries
#     Approved By | <name> | <signature>
# Matching "Approval" first therefore read the column headings as if they were
# the approver's name, and reported all 16 policies as signed by
# "Responsibility | Signature". That is how this check produced the wrong
# approval figure twice.
HEADER_WORDS = {"responsibility", "signature", "role", "date", "activity", "name"}


def approval_of(xml):
    """(template, signature_cells) for the approval row, handling both templates.

    Prefers the explicit "Approved By" data row. Falls back to "Approval" only
    where it is a data row - identified by its remaining cells not being column
    headings.
    """
    fallback = None
    for row in tables(xml):
        if not row:
            continue
        head = row[0].strip()
        if not APPROVAL_ROW.match(head):
            continue

        rest = [c for c in row[1:] if c.strip()]
        is_header = bool(rest) and all(c.strip().lower() in HEADER_WORDS for c in rest)
        if is_header:
            continue

        if re.match(r"approved", head, re.I):
            return "policy", rest          # unambiguous
        if fallback is None:
            fallback = ("procedure", rest)

    return fallback if fallback else (None, None)


def check_approvals(docs):
    unapproved, approved, no_block = [], [], []
    for rel, path, xml in docs:
        template, rest = approval_of(xml)
        if template is None:
            no_block.append(rel)
        elif rest:
            approved.append((rel, template, " | ".join(rest)))
        else:
            unapproved.append((rel, template))

    out = []
    if unapproved:
        ev = [(rel, "%s template — approval row present and empty" % t, "")
              for rel, t in unapproved]
        out.append(Finding("high", "unapproved",
                           "%d governing document(s) carry an approval row with no name, date or signature."
                           % len(unapproved), ev))
    if no_block:
        out.append(Finding("medium", "no-approval-block",
                           "%d document(s) have no approval block at all." % len(no_block),
                           [(r, "no Approved By / Approval row found", "") for r in no_block]))
    return out, {"unapproved": len(unapproved), "approved": len(approved),
                 "noBlock": len(no_block), "approvedList": approved}


GLOSSARY_ROW = re.compile(r"^[A-Z][A-Z0-9/&\. ]{0,7}$")


def check_roles(docs):
    """Abbreviations defined more than one way across the controlled set."""
    defs = defaultdict(lambda: defaultdict(list))   # abbr -> definition -> [files]
    for rel, path, xml in docs:
        for row in tables(xml):
            if len(row) < 2:
                continue
            abbr, meaning = row[0].strip(), row[1].strip()
            if not abbr or not meaning or len(meaning) > 45:
                continue
            if GLOSSARY_ROW.match(abbr) and abbr not in ("DEFINITION", "ROLE"):
                defs[abbr][meaning].append(rel)

    conflicts = {a: m for a, m in defs.items() if len(m) > 1}
    out = []
    if conflicts:
        ev = []
        for abbr in sorted(conflicts):
            for meaning, files in sorted(conflicts[abbr].items()):
                ev.append((files[0], "%s = %s" % (abbr, meaning),
                           "defined this way in %d document(s)" % len(files)))
        out.append(Finding("high", "role-vocabulary",
                           "%d abbreviation(s) are defined differently in different controlled documents: %s."
                           % (len(conflicts), ", ".join(sorted(conflicts))), ev))
    return out, {"conflicts": conflicts, "defined": len(defs)}


SUPERSEDED = [
    (re.compile(r"ISO\s*19011:\s*2011"), "ISO 19011:2011", "ISO 19011:2018"),
    (re.compile(r"ISO/?IEC\s*27001:\s*2013"), "ISO 27001:2013", "ISO 27001:2022"),
    (re.compile(r"ISO/?IEC\s*27002:\s*2013"), "ISO 27002:2013", "ISO 27002:2022"),
    (re.compile(r"ISO\s*9001:\s*2008"), "ISO 9001:2008", "ISO 9001:2015"),
    (re.compile(r"ISO/?IEC\s*27005:\s*2011"), "ISO 27005:2011", "ISO 27005:2022"),
]


def check_standards(docs):
    ev = []
    for rel, path, xml in docs:
        text = plain(xml)
        for pattern, found, current in SUPERSEDED:
            m = pattern.search(text)
            if m:
                start = max(0, m.start() - 90)
                ev.append((rel, "%s — superseded by %s" % (found, current),
                           text[start:m.end() + 90].strip()))
    out = []
    if ev:
        out.append(Finding("high", "superseded-standard",
                           "%d citation(s) of a superseded standard." % len(ev), ev))
    return out, {"count": len(ev)}


# Ordered longest-first so "every six months" wins over "six months" and the
# same sentence is not counted twice.
#
# "semi-annually" and "bi-annually" are listed EXPLICITLY and matched first.
# Without them, annually matches inside "semi-annually" - the hyphen is a
# word boundary - and a document saying "reviewed semi-annually" gets reported
# as saying "annually", which is the opposite interval. That produced two false
# findings on the first run.
PERIODS = [
    ("semi-annually", 182), ("semi annually", 182),
    ("bi-annually", 182), ("biannually", 182), ("biannual", 182),
    ("every six months", 182), ("six-monthly", 182), ("six monthly", 182),
    ("half-yearly", 182), ("twice a year", 182), ("six months", 182),
    ("every year", 365), ("annually", 365), ("annual", 365), ("yearly", 365),
    ("quarterly", 91), ("monthly", 30), ("weekly", 7),
]

# How a period is described back to the reader, so "annual" and "annually" are
# not presented as though they were different intervals.
PERIOD_NAME = {7: "weekly", 30: "monthly", 91: "quarterly",
               182: "six-monthly", 365: "annual"}
TOPICS = {
    "internal audit": re.compile(r"internal audit", re.I),
    "management review": re.compile(r"management review", re.I),
}


def check_intervals(docs):
    """Conflicting review intervals for the same activity.

    Two traps this has to avoid, both of which produced wrong findings on the
    first run:

      1. "semi-annually" contains "annually" with a word boundary before it, so
         a naive match reports a document saying SIX-MONTHLY as saying ANNUAL -
         the opposite interval. PERIODS is ordered longest-first and the first
         match wins, so "semi-annually" is consumed before "annually" is tried.

      2. The same sentence matching several synonyms was recorded several
         times, so one document appeared to state "every six months" AND "six
         months" as though those were different commitments. One sentence now
         yields one interval.

    Findings are reported in periods, not in the words used, so "annual" and
    "annually" are not presented as a disagreement.
    """
    claims = defaultdict(list)
    for rel, path, xml in docs:
        text = plain(xml)
        for sentence in re.split(r"(?<=[.!?])\s+", text):
            sent = " ".join(sentence.split())
            if len(sent) > 400:
                continue
            for topic, tre in TOPICS.items():
                if not tre.search(sent):
                    continue
                for word, days in PERIODS:
                    if re.search(r"\b" + re.escape(word) + r"\b", sent, re.I):
                        claims[topic].append((rel, word, days, sent))
                        break

    out = []

    # A document contradicting ITSELF is a stronger finding than two documents
    # disagreeing: there is no question of which one governs, and no reading
    # under which both are true. Reported separately for that reason.
    for topic, lst in claims.items():
        per_doc = defaultdict(list)
        for f, w, d, s in lst:
            per_doc[f].append((w, d, s))
        for f, entries in per_doc.items():
            periods = {d for _w, d, _s in entries}
            if len(periods) > 1:
                out.append(Finding(
                    "high", "self-contradiction",
                    "%s: `%s` states two different intervals for the same activity (%s)."
                    % (topic, f, " and ".join(PERIOD_NAME.get(d, str(d)) for d in sorted(periods))),
                    [(f, 'says "%s" (%s)' % (w, PERIOD_NAME.get(d, d)), s) for w, d, s in entries]))

    for topic, lst in claims.items():
        distinct = sorted({d for _f, _w, d, _s in lst})
        if len(distinct) > 1:
            ev = [(f, 'says "%s" (%s)' % (w, PERIOD_NAME.get(d, d)), s)
                  for f, w, d, s in lst]
            out.append(Finding(
                "high", "conflicting-interval",
                "%s: the controlled set specifies %s across different documents."
                % (topic, " and ".join(PERIOD_NAME.get(d, str(d)) for d in distinct)),
                ev))
    return out, {"topics": {k: len(v) for k, v in claims.items()}}


def check_duplicates(src, docs):
    """By CONTENT hash, not title - the earlier title-based check flagged the
    recert pack's legitimate copies as duplicates."""
    by_hash = defaultdict(list)
    for rel, path, _xml in docs:
        with open(path, "rb") as fh:
            by_hash[hashlib.sha256(fh.read()).hexdigest()].append(rel)
    dupes = {h: f for h, f in by_hash.items() if len(f) > 1}
    out = []
    if dupes:
        ev = []
        for h, files in dupes.items():
            ev.append((files[0], "identical to %s" % ", ".join(files[1:]), ""))
        out.append(Finding("medium", "duplicate-content",
                           "%d set(s) of byte-identical documents inside the governing set." % len(dupes), ev))
    return out, {"sets": len(dupes)}


def check_form_references(src, docs):
    """Cross-references resolved against the filesystem, ALL extensions."""
    existing = set()
    for root, _d, names in os.walk(src):
        for n in names:
            m = re.search(r"ISMS-FRM-(\d+)", n, re.I)
            if m:
                existing.add("ISMS-FRM-%s" % m.group(1).zfill(2))

    referenced = defaultdict(list)
    for rel, path, xml in docs:
        for m in re.finditer(r"ISMS-FRM-(\d+)", plain(xml), re.I):
            referenced["ISMS-FRM-%s" % m.group(1).zfill(2)].append(rel)

    missing = {f: v for f, v in referenced.items() if f not in existing}
    out = []
    if missing:
        ev = [(v[0], "references %s" % f, "no file with that identifier exists")
              for f, v in sorted(missing.items())]
        out.append(Finding("medium", "dangling-reference",
                           "%d referenced form(s) do not exist." % len(missing), ev))
    return out, {"formsOnDisk": len(existing), "referenced": len(referenced),
                 "missing": len(missing)}



# ── Statement of Applicability ───────────────────────────────────────────────

ANNEX_A_2022 = None   # loaded lazily from the app's framework model


def _annex_a():
    """The full Annex A control set, from collector/shared/frameworks/iso27001.js.

    Read from the app rather than hardcoded here so the two cannot disagree
    about what the standard contains.
    """
    global ANNEX_A_2022
    if ANNEX_A_2022 is None:
        import json
        import subprocess
        here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        out = subprocess.run(
            ["node", "-e",
             "const i=require('./collector/shared/frameworks/iso27001');"
             "console.log(JSON.stringify(Object.fromEntries("
             "Object.entries(i.ANNEX_A).map(([k,v])=>[k,v.title]))))"],
            capture_output=True, text=True, cwd=here)
        ANNEX_A_2022 = json.loads(out.stdout) if out.returncode == 0 else {}
    return ANNEX_A_2022


def xlsx_strings(path):
    try:
        z = zipfile.ZipFile(path)
    except Exception:
        return [], {}
    shared = []
    if "xl/sharedStrings.xml" in z.namelist():
        ss = z.read("xl/sharedStrings.xml").decode("utf-8", "replace")
        for si in re.findall(r"<si>(.*?)</si>", ss, re.S):
            shared.append("".join(re.findall(r"<t[^>]*>(.*?)</t>", si, re.S)))
    return shared, z


def check_soa(src):
    """Every Annex A control must appear in the SoA, included or excluded.

    Clause 6.1.3(d) requires the Statement of Applicability to cover the whole
    of Annex A: inclusions with justification, exclusions with justification,
    and confirmation that nothing necessary has been omitted. A control that is
    simply absent is neither included nor excluded, and SoA completeness is one
    of the first things a certification body checks.
    """
    full = _annex_a()
    if not full:
        return [], {"error": "could not load Annex A from the framework model"}

    soas = []
    for root, _dirs, names in os.walk(src):
        for n in names:
            if n.startswith("~$") or not n.lower().endswith(".xlsx"):
                continue
            if not re.search(r"soa|statement of applicab", n, re.I):
                continue
            rel = os.path.relpath(os.path.join(root, n), src).replace(os.sep, "/")
            if EXCLUDE.match(rel.split("/")[0]):
                continue
            soas.append((rel, os.path.join(root, n)))

    out, stats = [], {}
    for rel, path in soas:
        shared, _z = xlsx_strings(path)
        listed = set()
        for t in shared:
            m = re.match(r"^A\.(\d+\.\d+)", t.strip())
            if m:
                listed.add(m.group(1))
        if not listed:
            continue

        missing = sorted(set(full) - listed, key=lambda x: [int(q) for q in x.split(".")])
        stats[rel] = {"listed": len(listed), "missing": len(missing)}
        if missing:
            out.append(Finding(
                "high", "soa-incomplete",
                "`%s` lists %d of the %d Annex A controls; %d are neither included nor excluded."
                % (rel, len(listed), len(full), len(missing)),
                [(rel, "A.%s absent from the SoA" % m, full.get(m, "")) for m in missing]))

    if len(soas) > 1:
        out.append(Finding(
            "medium", "multiple-soa",
            "%d Statements of Applicability exist outside the recert pack; only one can be the controlled record."
            % len(soas), [(rel, "Statement of Applicability", "") for rel, _p in soas]))

    return out, stats


# ── report ───────────────────────────────────────────────────────────────────

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default="C:/ISO27001-ISMS")
    ap.add_argument("--out", default="findings.md")
    args = ap.parse_args()

    all_pkgs = packages(args.src)
    governing, clause, excluded, unreadable = [], [], [], []

    for rel, path in all_pkgs:
        top = rel.split("/")[0]
        xml = read_part(path, "word/document.xml") if rel.lower().endswith(".docx") else None
        if rel.lower().endswith(".docx") and xml is None:
            unreadable.append(rel)
            continue
        if EXCLUDE.match(top):
            excluded.append(rel)
        elif top in GOVERNING and rel.lower().endswith(".docx"):
            governing.append((rel, path, xml))
        elif CLAUSE_SECTIONS.match(top) and rel.lower().endswith(".docx"):
            clause.append((rel, path, xml))

    scope = governing + clause

    findings = []
    org_f, org_s = check_organisation(scope);            findings += org_f
    app_f, app_s = check_approvals(governing);           findings += app_f
    rol_f, rol_s = check_roles(scope);                   findings += rol_f
    std_f, std_s = check_standards(scope);               findings += std_f
    int_f, int_s = check_intervals(scope);               findings += int_f
    dup_f, dup_s = check_duplicates(args.src, scope);    findings += dup_f
    ref_f, ref_s = check_form_references(args.src, scope); findings += ref_f
    soa_f, soa_s = check_soa(args.src);                    findings += soa_f

    order = {"high": 0, "medium": 1, "low": 2}
    findings.sort(key=lambda f: (order[f.severity], f.kind))

    L = []
    L.append("# ISMS findings")
    L.append("")
    L.append("Every finding below quotes its source. Counts are of documents actually")
    L.append("parsed, not of documents assumed to exist.")
    L.append("")
    L.append("## What was examined")
    L.append("")
    L.append("| | |")
    L.append("|---|---:|")
    L.append("| Packages found | %d |" % len(all_pkgs))
    L.append("| Governing documents (01-Policies, 02-Procedures) | %d |" % len(governing))
    L.append("| Clause-section documents (05-12) | %d |" % len(clause))
    L.append("| Excluded (03-Report, recert pack, General) | %d |" % len(excluded))
    L.append("| Unreadable | %d |" % len(unreadable))
    L.append("")
    L.append("The recert submission pack is excluded deliberately: it is a compiled copy")
    L.append("of documents counted elsewhere, and including it double-counts every")
    L.append("finding. Spreadsheets are excluded from text checks - they carry records,")
    L.append("not governing statements - but ARE included when resolving form references.")
    L.append("")

    if unreadable:
        L.append("Could not be parsed, so nothing below covers them:")
        L.append("")
        for u in unreadable:
            L.append("- `%s`" % u)
        L.append("")

    counts = {s: sum(1 for f in findings if f.severity == s) for s in ("high", "medium", "low")}
    L.append("## Findings: %d high, %d medium, %d low" % (counts["high"], counts["medium"], counts["low"]))
    L.append("")
    for i, f in enumerate(findings, 1):
        L.append("### %d. [%s] %s" % (i, f.severity.upper(), f.kind))
        L.append("")
        L.append(f.md())
        L.append("")

    L.append("## Checks that found nothing")
    L.append("")
    clean = []
    if not dup_s["sets"]:
        clean.append("No byte-identical duplicates within the governing set.")
    if not ref_s["missing"]:
        clean.append("All %d referenced ISMS-FRM identifiers resolve to a file on disk (%d forms present)."
                     % (ref_s["referenced"], ref_s["formsOnDisk"]))
    if not std_s["count"]:
        clean.append("No superseded standard citations.")
    if org_s["current"] and not org_s["former"]:
        clean.append("All documents name the current organisation.")
    for c in clean:
        L.append("- %s" % c)
    if not clean:
        L.append("- _None; every check returned at least one finding._")
    L.append("")

    L.append("## Approval position")
    L.append("")
    L.append("| | |")
    L.append("|---|---:|")
    L.append("| Approval row present and signed | %d |" % app_s["approved"])
    L.append("| Approval row present and empty | %d |" % app_s["unapproved"])
    L.append("| No approval block found | %d |" % app_s["noBlock"])
    L.append("")
    if app_s["approvedList"]:
        L.append("Signed:")
        L.append("")
        for rel, template, content in app_s["approvedList"]:
            L.append("- `%s` (%s template) — %s" % (rel, template, content))
        L.append("")

    with open(args.out, "w", encoding="utf-8") as fh:
        fh.write("\n".join(L) + "\n")

    print("\n".join(L[:4]))
    print("\nExamined %d governing + %d clause-section documents." % (len(governing), len(clause)))
    print("%d high, %d medium, %d low." % (counts["high"], counts["medium"], counts["low"]))
    print("Written to %s" % args.out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
