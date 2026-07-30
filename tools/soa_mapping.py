#!/usr/bin/env python3
"""Resolve the Statement of Applicability's reference column against the library.

WHY THIS EXISTS
The SoA already names, for each Annex A control, the documents that satisfy it -
"A.5.3 Segregation of duties -> Access Control Policy; Change Management
Procedure". That is an authoritative control-to-document mapping written by the
organisation, and it is better than anything derivable by matching titles: an
earlier attempt at fuzzy matching bound "Asset Management Policy" to "Change
Management Policy" on the strength of a shared word.

So this reads the mapping rather than inferring one, and then asks the question
the SoA cannot answer by itself: does each referenced document actually exist?

A reference to a document that is not in the library is a control claiming
evidence that cannot be produced - which is exactly what an assessor tests when
they pick a control and ask to see the document behind it.

Usage:
  python tools/soa_mapping.py --src "C:/ISO27001-ISMS" --out tools/soa-mapping.json
"""

import argparse
import difflib
import json
import os
import re
import sys
import zipfile
from collections import defaultdict

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

EXCLUDE_TOP = re.compile(r"^(04-ISO27001_2022_Recert_SubmissionPack)")

# References that name a system, a report or a configuration rather than a
# controlled document. These are legitimate evidence sources, but they are not
# expected to be files in the library, so reporting them as missing documents
# would be wrong.
NON_DOCUMENT = re.compile(
    r"\b(configuration|config|report|reports|logs?|dashboard|console|portal|"
    r"defender|intune|entra|azure|screenshots?|records?|register|evidence|"
    r"tenant|settings|policy set|baseline)\b", re.I)

# Evidence that exists, but not as a document in the ISMS library: signed
# contracts, HR case files, training platforms. Reporting these as "missing
# documents" would overstate the gap - the SoA is right to cite them and they
# are simply held elsewhere. What matters for an audit is that the SoA says
# where, and that someone can produce them when asked.
HELD_ELSEWHERE = re.compile(
    r"\b(contract|contracts|agreement|agreements|nda|ndas|"
    r"hr|payroll|recruitment|disciplinary|onboarding|offboarding|"
    r"programme|program|training|awareness|induction)\b", re.I)


def shared_strings(z):
    if "xl/sharedStrings.xml" not in z.namelist():
        return []
    ss = z.read("xl/sharedStrings.xml").decode("utf-8", "replace")
    return ["".join(re.findall(r"<t[^>]*>(.*?)</t>", si, re.S))
            for si in re.findall(r"<si>(.*?)</si>", ss, re.S)]


def sheet_rows(z, sheet, shared):
    xml = z.read(sheet).decode("utf-8", "replace")
    rows = []
    for r in re.findall(r"<row[^>]*>(.*?)</row>", xml, re.S):
        cells = []
        for m in re.finditer(r"<c([^>]*)>(.*?)</c>", r, re.S):
            attrs, body = m.group(1), m.group(2)
            v = re.search(r"<v>(.*?)</v>", body, re.S)
            if v:
                val = v.group(1)
                if 't="s"' in attrs:
                    i = int(val)
                    cells.append(shared[i] if i < len(shared) else "")
                else:
                    cells.append(val)
            else:
                cells.append("")
        rows.append(cells)
    return rows


def unescape(s):
    for a, b in (("&amp;", "&"), ("&lt;", "<"), ("&gt;", ">"),
                 ("&quot;", '"'), ("&apos;", "'")):
        s = s.replace(a, b)
    return s


def read_soa(path):
    """[{control, title, applicable, justification, references[]}] from the 2022 sheet."""
    z = zipfile.ZipFile(path)
    shared = shared_strings(z)
    out = []
    for sheet in sorted(n for n in z.namelist()
                        if re.match(r"xl/worksheets/sheet\d+\.xml$", n)):
        for row in sheet_rows(z, sheet, shared):
            if not row:
                continue
            m = re.match(r"^A\.(\d+\.\d+)\s*(.*)$", unescape(row[0]).strip())
            if not m:
                continue
            cid, title = m.group(1), m.group(2).strip()
            applicable = unescape(row[2]).strip() if len(row) > 2 else ""
            justification = unescape(row[3]).strip() if len(row) > 3 else ""
            refs_raw = unescape(row[4]).strip() if len(row) > 4 else ""
            refs = [r.strip() for r in re.split(r"[;,]\s*", refs_raw) if r.strip()]
            out.append({"control": cid, "title": title, "applicable": applicable,
                        "justification": justification, "references": refs})
    return out


def library_files(src):
    """Normalised name -> relative path, for every document in the library."""
    files = {}
    for root, _d, names in os.walk(src):
        for n in names:
            if n.startswith("~$") or not n.lower().endswith((".docx", ".xlsx", ".pdf")):
                continue
            rel = os.path.relpath(os.path.join(root, n), src).replace(os.sep, "/")
            if EXCLUDE_TOP.match(rel.split("/")[0]):
                continue
            base = re.sub(r"\.(docx|xlsx|pdf)$", "", n, flags=re.I)
            base = re.sub(r"^\d+\s*[-–]\s*", "", base)
            files[norm(base)] = rel
    return files


def norm(s):
    s = s.lower()
    s = re.sub(r"\b(policy|policies|procedure|procedures|plan|record|records|"
               r"document|manual|template|form)\b", " ", s)
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return " ".join(s.split())


def resolve(reference, files):
    """(relpath, how) or (None, reason).

    Whole-string similarity is too strict for this data. The SoA says
    "Information Classification Policy" where the library holds "Information
    Classification AND HANDLING Policy", and "Roles & Responsibilities
    Procedure" where the library holds "Information Security Roles and
    Responsibilities". Both are the same document under a slightly different
    name, and a similarity cutoff rejected both.

    So matching is by token containment first: if every significant word of the
    reference appears in a filename, or vice versa, it is the same document.
    Similarity is kept only as a last resort, and its result is labelled so a
    reader can see the match was approximate rather than certain.
    """
    if NON_DOCUMENT.search(reference):
        return None, "not-a-document"
    if HELD_ELSEWHERE.search(reference):
        return None, "held-elsewhere"

    key = norm(reference)
    if not key:
        return None, "empty"
    if key in files:
        return files[key], "exact"

    ref_tokens = set(key.split())
    if ref_tokens:
        best = None
        for name, path in files.items():
            name_tokens = set(name.split())
            if not name_tokens:
                continue
            # one name's significant words wholly contained in the other's
            if ref_tokens <= name_tokens or name_tokens <= ref_tokens:
                overlap = len(ref_tokens & name_tokens)
                if best is None or overlap > best[0]:
                    best = (overlap, path, name)
        if best:
            return best[1], "contains(%s)" % best[2]

    near = difflib.get_close_matches(key, list(files), n=1, cutoff=0.80)
    if near:
        return files[near[0]], "approx(%s)" % near[0]
    return None, "unresolved"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default="C:/ISO27001-ISMS")
    ap.add_argument("--soa", default=None)
    ap.add_argument("--out", default="tools/soa-mapping.json")
    args = ap.parse_args()

    soa_path = args.soa
    if not soa_path:
        for root, _d, names in os.walk(args.src):
            for n in names:
                if re.search(r"soa", n, re.I) and n.lower().endswith(".xlsx") \
                   and not n.startswith("~$") \
                   and not EXCLUDE_TOP.match(
                       os.path.relpath(os.path.join(root, n), args.src)
                       .replace(os.sep, "/").split("/")[0]):
                    soa_path = os.path.join(root, n)
        if not soa_path:
            print("No Statement of Applicability found under %s" % args.src)
            return 1

    controls = read_soa(soa_path)
    files = library_files(args.src)

    resolved, unresolved, non_doc, elsewhere = 0, [], 0, 0
    approx = []
    per_control = []
    for c in controls:
        entries = []
        for ref in c["references"]:
            path, how = resolve(ref, files)
            if path:
                resolved += 1
                if how.startswith("approx"):
                    approx.append((c["control"], ref, how))
            elif how == "not-a-document":
                non_doc += 1
            elif how == "held-elsewhere":
                elsewhere += 1
            else:
                unresolved.append((c["control"], ref))
            entries.append({"reference": ref, "path": path, "match": how})
        per_control.append({**c, "resolved": entries})

    total_refs = sum(len(c["references"]) for c in controls)
    no_refs = [c["control"] for c in controls if not c["references"]]

    print("Statement of Applicability: %s" % os.path.relpath(soa_path, args.src).replace(os.sep, "/"))
    print("  controls listed        : %d" % len(controls))
    print("  applicable             : %d" % sum(1 for c in controls
                                                if c["applicable"].lower().startswith("y")))
    print("  with no reference       : %d" % len(no_refs))
    print("  references total        : %d" % total_refs)
    print("  resolved to a document  : %d  (of which %d approximate)" % (resolved, len(approx)))
    print("  system / report evidence: %d" % non_doc)
    print("  held outside the library: %d  (contracts, HR, training)" % elsewhere)
    print("  NO DOCUMENT FOUND       : %d" % len(unresolved))

    if unresolved:
        by_ref = defaultdict(list)
        for cid, ref in unresolved:
            by_ref[ref].append(cid)
        print("\nReferenced by the SoA but not found in the library:")
        for ref, cids in sorted(by_ref.items(), key=lambda kv: -len(kv[1])):
            print("  %-52s A.%s" % (ref[:50], ", A.".join(cids[:6]) + ("..." if len(cids) > 6 else "")))

    if approx:
        print("\nMatched only approximately - confirm these are the same document:")
        for cid, ref, how in approx[:12]:
            print("  A.%-8s %-40s -> %s" % (cid, ref[:38], how[:60]))

    with open(args.out, "w", encoding="utf-8") as fh:
        json.dump({"soa": os.path.relpath(soa_path, args.src).replace(os.sep, "/"),
                   "controls": per_control}, fh, indent=2)
    print("\nMapping written to %s" % args.out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
