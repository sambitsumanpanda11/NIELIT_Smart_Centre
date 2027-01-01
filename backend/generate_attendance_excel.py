"""
NIELIT Smart Centre - Generate Biometric Attendance Excel Report (CLI)
======================================================================
Generates a comprehensive multi-sheet Excel spreadsheet report:
- Sheet 1: Classroom Attendance Summary (Entries, Exits, Headcount per Classroom/Lab)
- Sheet 2: Student Details & Timestamps (Student ID, Name, Entry/Exit times, In-Class Duration)
- Sheet 3: Biometric Turnstile Audit Log (Chronological punch events)

Usage:
  # 1. Generate default report in project root:
  .\\backend\\venv\\Scripts\\python.exe backend\\generate_attendance_excel.py

  # 2. Specify custom output path:
  .\\backend\\venv\\Scripts\\python.exe backend\\generate_attendance_excel.py --output "My_Class_Attendance.xlsx"

  # 3. Open the file in Microsoft Excel automatically upon creation:
  .\\backend\\venv\\Scripts\\python.exe backend\\generate_attendance_excel.py --open
"""

import argparse
import os
import sys

# Ensure backend root is on sys.path
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(SCRIPT_DIR)
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from app.services.attendance_report_service import save_attendance_excel_file


def print_banner():
    print("=" * 80)
    print("   NIELIT SMART CENTRE — BIOMETRIC ATTENDANCE EXCEL REPORT GENERATOR")
    print("=" * 80)


def print_summary_table(dataset):
    totals = dataset["totals"]
    print(f"\nReport Generated : {dataset['generated_at']}")
    print(f"Total Enrolled   : {totals['total_enrolled']} Students")
    print(f"Total Entries    : {totals['total_entries']} Biometric IN Punches")
    print(f"Total Exits      : {totals['total_exits']} Biometric OUT Punches")
    print(f"Currently Present: {totals['total_present']} Students Inside")
    print(f"Total Absent     : {totals['total_absent']} Students")
    print(f"Attendance Rate  : {totals['overall_attendance_rate']}%")
    print("-" * 80)
    print(f"{'Room':<10} {'Room Name':<20} {'Batch':<22} {'Enrolled':<9} {'Entered':<8} {'Exited':<8} {'Present':<8} {'Rate':<6}")
    print("-" * 80)

    for c in dataset["classroom_summaries"]:
        print(f"{c['room_code']:<10} {c['room_name'][:19]:<20} {c['batch_name'][:21]:<22} {c['enrolled']:<9} {c['total_entries']:<8} {c['total_exits']:<8} {c['currently_present']:<8} {c['attendance_rate']:>5}%")

    print("-" * 80)
    print(f"{'TOTAL':<10} {'ALL FACILITIES':<20} {'ALL BATCHES':<22} {totals['total_enrolled']:<9} {totals['total_entries']:<8} {totals['total_exits']:<8} {totals['total_present']:<8} {totals['overall_attendance_rate']:>5}%")
    print("=" * 80)


def main():
    parser = argparse.ArgumentParser(description="Generate NIELIT Biometric Attendance Excel Report")
    parser.add_argument(
        "--output", "-o",
        default=os.path.join(PROJECT_ROOT, "NIELIT_Biometric_Attendance_Report.xlsx"),
        help="Target output path for the .xlsx file"
    )
    parser.add_argument(
        "--open",
        action="store_true",
        help="Automatically open the generated Excel file in default viewer"
    )

    args = parser.parse_args()
    print_banner()

    out_path = os.path.abspath(args.output)
    print(f"\n[1/3] Generating attendance telemetry dataset from live biometric scanners...")
    dataset = save_attendance_excel_file(out_path)

    print(f"[2/3] Building multi-sheet styled workbook:")
    print(f"       -> Sheet 1: Classroom Attendance Summary ({len(dataset['classroom_summaries'])} facilities)")
    print(f"       -> Sheet 2: Student Attendance Details ({len(dataset['student_details'])} student records)")
    print(f"       -> Sheet 3: Biometric Punch Audit Log ({len(dataset.get('raw_punches', []))} events)")

    print(f"[3/3] Successfully saved Excel report:")
    print(f"       -> {out_path} ({os.path.getsize(out_path):,} bytes)")

    print_summary_table(dataset)

    if args.open:
        try:
            os.startfile(out_path)
            print(f"Opened file in default application: {out_path}")
        except Exception as e:
            print(f"Could not open file automatically: {e}")

    print("\nSUCCESS: Biometric attendance Excel sheet created successfully!")


if __name__ == "__main__":
    main()
