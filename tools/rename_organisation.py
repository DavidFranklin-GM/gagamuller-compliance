#!/usr/bin/env python3
"""Rewrite the organisation name across the controlled ISMS library.

WHY THIS IS NEEDED
30 of the 31 policies and procedures name "Nalitec Complete Consultancy Ltd".
The set was supplied by CDL Group built around Nalitec and never rebranded; only
the Privacy Policy says GagaMuller. The scope statement of the Information
Security Policy - the first thing a certification auditor reads - currently
states that the policy applies to the employees of a different company.

WHY IT WRITES TO AN OUTPUT DIRECTORY AND NEVER IN PLACE
These are approved, controlled documents inside an audit cycle. Editing them
directly would breach 02-Procedures/01 - Control of Documented Information,
which requires changes to go through ISMS-FRM-04, and would leave 30 documents
with altered Modified dates and no corresponding change request - a Clause 7.5
finding created while fixing a different one.

So this produces corrected copies plus a change summary. Putting them back, with
version bumps and re-approval, is a documented change and stays a human
decision.

WHY PYTHON IN AN OTHERWISE NODE REPOSITORY
The whole job is OOXML package surgery. Python's zipfile is stdlib and gets the
details right - per-entry compression, entry order, CRCs. Node has no stdlib
equivalent, and this environment has no `zip` binary either. A hand-rolled zip
writer producing a subtly malformed controlled document is a worse outcome than
one script in a second language.

Usage:
  python tools/rename_organisation.py --src "C:/ISO27001-ISMS" --out ./renamed --dry-run
  python tools/rename_organisation.py --src "C:/ISO27001-ISMS" --out ./renamed
  python tools/rename_organisation.py ... --all     include normally-excluded paths
"""

import argparse
import os
import re
import shutil
import sys
import zipfile

# Longest form first, so the full company name is not left as "GagaMuller
# Complete Consultancy Ltd". The possessive forms matter: several documents use
# a curly apostrophe, which an exact company-name match misses - that is how
# "Nalitec's" survived the first import.
# Note the absence of a trailing \.? on the first pattern. "Ltd." carries a
# period that is usually also the sentence's, so consuming it would silently
# drop punctuation - "...applies to all employees of GagaMuller" with no full
# stop. Leaving it alone is correct either way: "Ltd." becomes "GagaMuller."
# and "Ltd and its" becomes "GagaMuller and its". This did not bite in practice
# only because Word happened to split the period into a separate run.
REPLACEMENTS = [
    (re.compile(r"Nalitec\s+Complete\s+Consultancy\s+(?:Ltd|Limited)"), "GagaMuller"),
    (re.compile(r"Nalitec[\u2019']s"), "GagaMuller\u2019s"),
    (re.compile(r"Nalitec"), "GagaMuller"),
]

# Parts of an OOXML package that carry visible text. Everything else is copied
# byte-identical, so styling, numbering and relationships are untouched.
#
# In this library the Word documents carry the name in the body only; the
# non-body occurrences are all in xl/sharedStrings.xml. Headers and footers are
# still checked because a document.xml-only replace would leave the old name on
# every page while looking finished in the text - a silent failure.
TEXT_PARTS = [
    re.compile(r"^word/document\.xml$"),
    re.compile(r"^word/header\d*\.xml$"),
    re.compile(r"^word/footer\d*\.xml$"),
    re.compile(r"^word/footnotes\.xml$"),
    re.compile(r"^word/endnotes\.xml$"),
    re.compile(r"^word/comments\.xml$"),
    re.compile(r"^docProps/core\.xml$"),
    re.compile(r"^docProps/app\.xml$"),
    re.compile(r"^xl/sharedStrings\.xml$"),
    re.compile(r"^xl/worksheets/sheet\d+\.xml$"),
]

# Excluded from the controlled-document change by default.
#
# The recert submission pack is a compiled copy of documents counted elsewhere.
# Editing both halves independently produces two versions of the same policy
# that can drift - the pack should be recompiled from the corrected originals
# once this change is approved, not separately rewritten.
#
# Competence records are individuals' CVs. A CV naming a former employer is
# correct, and rewriting someone's employment history to fix a branding problem
# would be wrong regardless of what it does to the audit.
EXCLUDED = [
    (re.compile(r"^04-ISO27001_2022_Recert_SubmissionPack"),
     "recert pack - recompile from the corrected originals instead"),
    (re.compile(r"Competence_Records", re.I),
     "personal record - a CV naming a former employer is accurate"),
    (re.compile(r"C\.V\.docx$", re.I), "personal record"),
]


def is_text_part(name):
    return any(p.match(name) for p in TEXT_PARTS)


def exclusion_for(rel):
    for pattern, why in EXCLUDED:
        if pattern.search(rel):
            return why
    return None


def replace_all(text):
    count = 0
    for pattern, to in REPLACEMENTS:
        text, n = pattern.subn(to, text)
        count += n
    return text, count


def rewrite(src_file, dest_file, dry_run):
    """Return {part: count}. Writes dest_file unless dry_run."""
    per_part = {}

    with zipfile.ZipFile(src_file) as zin:
        infos = zin.infolist()
        for info in infos:
            if not is_text_part(info.filename):
                continue
            raw = zin.read(info.filename).decode("utf-8")
            _, n = replace_all(raw)
            if n:
                per_part[info.filename] = n

        if not per_part or dry_run:
            return per_part

        os.makedirs(os.path.dirname(dest_file) or ".", exist_ok=True)
        # Entry order and per-entry compression are preserved: some consumers
        # care about [Content_Types].xml appearing first, and re-compressing a
        # stored entry changes the package for no reason.
        with zipfile.ZipFile(dest_file, "w") as zout:
            for info in infos:
                data = zin.read(info.filename)
                if info.filename in per_part:
                    data = replace_all(data.decode("utf-8"))[0].encode("utf-8")
                out_info = zipfile.ZipInfo(info.filename, date_time=info.date_time)
                out_info.compress_type = info.compress_type
                out_info.external_attr = info.external_attr
                zout.writestr(out_info, data)

    return per_part


def verify(dest_file):
    """The rewritten package must still open, and must no longer name the old org."""
    problems = []
    try:
        with zipfile.ZipFile(dest_file) as z:
            bad = z.testzip()
            if bad:
                return ["corrupt entry: " + bad]
            names = z.namelist()
            if "[Content_Types].xml" not in names:
                problems.append("missing [Content_Types].xml")
            for name in names:
                if not is_text_part(name):
                    continue
                if "Nalitec" in z.read(name).decode("utf-8", "replace"):
                    problems.append("still names Nalitec in " + name)
    except Exception as e:                                  # noqa: BLE001
        return ["unreadable: %s" % e]
    return problems


def change_summary(changed, total):
    L = [
        "# Change request: organisation name correction",
        "",
        "## Reason for change",
        "",
        "The ISMS document set was supplied by CDL Group built around Nalitec",
        "Complete Consultancy Ltd and was never rebranded. The documents therefore",
        "state that they apply to the employees, systems and scope of a different",
        "legal entity. The scope statement of the Information Security Policy is the",
        "first thing a certification auditor reads.",
        "",
        "## Nature of change",
        "",
        "Textual only. Every occurrence of the former organisation name is replaced",
        "with GagaMuller. No control, obligation, clause reference, Annex A mapping,",
        "responsibility or requirement is altered. Only the parts of each package",
        "carrying visible text were rewritten; formatting, numbering and",
        "relationships are unchanged.",
        "",
        "## Scope: %d document(s), %d occurrence(s)" % (len(changed), total),
        "",
        "| Document | Occurrences | Parts affected |",
        "|---|---:|---|",
    ]
    for rel, per_part in changed:
        L.append("| %s | %d | %s |" % (rel, sum(per_part.values()), ", ".join(per_part)))
    L += [
        "",
        "## Required before release",
        "",
        "- Version label incremented (V1.0 to V1.1) on each document",
        "- Change register row added within each document",
        "- Approved By completed - currently blank on 15 of 16 policies while the",
        "  library records them as Approved, so this change is also the opportunity",
        "  to close that gap",
        "- Approval by the Managing Director",
        "",
        "The document register collector will report each of these as a version",
        "change at its next run, which is the intended audit trail.",
        "",
    ]
    return "\n".join(L)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default="C:/ISO27001-ISMS")
    ap.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "renamed"))
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--all", action="store_true", help="include normally-excluded paths")
    args = ap.parse_args()

    files = []
    for root, _dirs, names in os.walk(args.src):
        for n in names:
            if n.lower().endswith((".docx", ".xlsx")) and not n.startswith("~$"):
                files.append(os.path.join(root, n))
    files.sort()

    changed, failed, skipped = [], [], []

    for f in files:
        rel = os.path.relpath(f, args.src).replace(os.sep, "/")

        why = None if args.all else exclusion_for(rel)
        if why:
            skipped.append((rel, why))
            continue

        dest = os.path.join(args.out, rel)
        try:
            per_part = rewrite(f, dest, args.dry_run)
        except Exception as e:                              # noqa: BLE001
            failed.append((rel, str(e)[:160]))
            continue

        if not per_part:
            continue

        problems = [] if args.dry_run else verify(dest)
        if problems:
            failed.append((rel, "; ".join(problems)))
        else:
            changed.append((rel, per_part))

    total = sum(sum(p.values()) for _rel, p in changed)

    print("\nOrganisation rename — %s\n" % ("DRY RUN" if args.dry_run else "written to " + args.out))
    print("scanned : %d package(s)" % len(files))
    print("changed : %d" % len(changed))
    print("skipped : %d%s" % (len(skipped), "" if args.all else " (use --all to include)"))
    print("failed  : %d\n" % len(failed))

    for rel, per_part in sorted(changed, key=lambda c: -sum(c[1].values())):
        print("  %4d  %s" % (sum(per_part.values()), rel))
        outside = [p for p in per_part if p != "word/document.xml"]
        if outside:
            print("        also in: %s" % ", ".join(outside))

    if skipped:
        by_reason = {}
        for rel, why in skipped:
            by_reason.setdefault(why, []).append(rel)
        print("\nSKIPPED:")
        for why, lst in by_reason.items():
            print("  %d x %s" % (len(lst), why))

    if failed:
        print("\nFAILED:")
        for rel, err in failed:
            print("  %s\n      %s" % (rel, err))

    print("\n%d occurrence(s) across %d document(s)." % (total, len(changed)))

    if not args.dry_run and changed:
        summary = os.path.join(args.out, "_change-summary.md")
        with open(summary, "w", encoding="utf-8") as fh:
            fh.write(change_summary(changed, total))
        print("Change summary for ISMS-FRM-04 written to %s" % summary)

    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
