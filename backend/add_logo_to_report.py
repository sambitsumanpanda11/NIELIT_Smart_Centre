"""Add the NIELIT logo to every sheet of an existing Excel report.

Save the logo as logo.png in the backend folder, then run:
    python add_logo_to_report.py "report.xlsx"
A new file ending in _logo.xlsx is created; the original is not changed.
"""
import sys
from copy import copy
from pathlib import Path

from openpyxl import load_workbook
from openpyxl.drawing.image import Image
from openpyxl.formula.translate import Translator

LOGO = Path(__file__).resolve().parent / "logo.png"
LOGO_HEIGHT = 70  # pixels


def add_logo(ws):
    # openpyxl does not move merged cells or row heights itself.
    merged = [copy(r) for r in ws.merged_cells.ranges]
    for r in merged:
        ws.unmerge_cells(r.coord)
    heights = {i: d.height for i, d in ws.row_dimensions.items() if d.height}
    freeze = ws.freeze_panes

    ws.insert_rows(1)

    for r in merged:
        r.shift(0, 1)
        ws.merge_cells(r.coord)
    for i in sorted(heights, reverse=True):
        ws.row_dimensions[i + 1].height = heights[i]
    for row in ws.iter_rows(min_row=2):
        for c in row:
            if c.data_type == "f" and isinstance(c.value, str):
                old = f"{c.column_letter}{c.row - 1}"
                c.value = Translator(c.value, origin=old).translate_formula(c.coordinate)
    if freeze:
        ws.freeze_panes = ws[freeze].offset(row=1).coordinate
    if ws.auto_filter.ref:
        from openpyxl.worksheet.cell_range import CellRange
        area = CellRange(ws.auto_filter.ref)
        area.shift(0, 1)
        ws.auto_filter.ref = area.coord

    ws.row_dimensions[1].height = LOGO_HEIGHT * 0.75 + 6  # points
    img = Image(str(LOGO))
    img.width = img.width * LOGO_HEIGHT / img.height
    img.height = LOGO_HEIGHT
    ws.add_image(img, "A1")


def main():
    if len(sys.argv) != 2:
        sys.exit('Usage: python add_logo_to_report.py "report.xlsx"')
    source = Path(sys.argv[1])
    if not source.exists():
        sys.exit(f"Report not found: {source}")
    if not LOGO.exists():
        sys.exit(f"Logo not found: {LOGO}")
    wb = load_workbook(source)
    for ws in wb.worksheets:
        add_logo(ws)
    out = source.with_name(source.stem + "_logo.xlsx")
    wb.save(out)
    print(f"Saved: {out}")


if __name__ == "__main__":
    main()
