import unittest
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import HTTPException

from app.routers import alerts


def make_preferences(**overrides):
    values = {
        "min_severity": "Medium",
        "notify_equipment_maintenance": True,
        "notify_pending_users": True,
        "notify_schedule_conflicts": True,
        "email_alerts_enabled": True,
        "recipient_email": "test@example.com",
    }
    values.update(overrides)
    return SimpleNamespace(**values)


def make_alert(alert_id, severity="High"):
    return {
        "alert_id": alert_id,
        "severity": severity,
        "alert_type": "Test alert",
        "message": "Synthetic test alert",
        "room_name": "Test room",
    }


class AlertPreferenceFilterTests(unittest.TestCase):

    def test_severity_threshold_excludes_lower_severity(self):
        pref = make_preferences(min_severity="High")
        items = [
            make_alert("LOW-TEST", "Low"),
            make_alert("MEDIUM-TEST", "Medium"),
            make_alert("HIGH-TEST", "High"),
        ]

        result = alerts._filter_alerts_by_preferences(items, pref)

        self.assertEqual([item["alert_id"] for item in result], ["HIGH-TEST"])

    def test_equipment_category_can_be_disabled(self):
        pref = make_preferences(notify_equipment_maintenance=False)
        items = [
            make_alert("EQUIPMENT-MAINTENANCE-REQUIRED"),
            make_alert("ROOM-ANOMALY"),
        ]

        result = alerts._filter_alerts_by_preferences(items, pref)

        self.assertEqual([item["alert_id"] for item in result], ["ROOM-ANOMALY"])

    def test_pending_registration_category_can_be_disabled(self):
        pref = make_preferences(notify_pending_users=False)
        items = [
            make_alert("AUTH-PENDING-REGISTRATIONS"),
            make_alert("ROOM-ANOMALY"),
        ]

        result = alerts._filter_alerts_by_preferences(items, pref)

        self.assertEqual([item["alert_id"] for item in result], ["ROOM-ANOMALY"])

    def test_schedule_conflict_category_can_be_disabled(self):
        pref = make_preferences(notify_schedule_conflicts=False)
        items = [
            make_alert("SCHEDULE-CONFLICTS-DETECTED"),
            make_alert("ROOM-ANOMALY"),
        ]

        result = alerts._filter_alerts_by_preferences(items, pref)

        self.assertEqual([item["alert_id"] for item in result], ["ROOM-ANOMALY"])

    def test_unknown_category_remains_if_severity_matches(self):
        pref = make_preferences()
        items = [make_alert("NEW-UNKNOWN-CATEGORY", "High")]

        result = alerts._filter_alerts_by_preferences(items, pref)

        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["alert_id"], "NEW-UNKNOWN-CATEGORY")

    def test_unknown_category_still_obeys_severity_threshold(self):
        pref = make_preferences(min_severity="High")
        items = [make_alert("NEW-UNKNOWN-CATEGORY", "Low")]

        result = alerts._filter_alerts_by_preferences(items, pref)

        self.assertEqual(result, [])


class SingleAlertDispatchPolicyTests(unittest.TestCase):

    def test_disabled_category_rejected_before_email_send(self):
        pref = make_preferences(notify_equipment_maintenance=False)
        requested_alert = make_alert("EQUIPMENT-MAINTENANCE-REQUIRED")

        with (
            patch.object(alerts, "_get_or_create_preferences", return_value=pref),
            patch.object(
                alerts,
                "generate_smart_alerts",
                return_value={"alerts": [requested_alert]},
            ),
            patch.object(alerts, "send_transactional_email") as send_email,
        ):
            with self.assertRaises(HTTPException) as raised:
                alerts.dispatch_alert_email(
                    payload=alerts.AlertDispatchRequest(
                        alert_id="EQUIPMENT-MAINTENANCE-REQUIRED",
                        dry_run=True,
                    ),
                    db=SimpleNamespace(),
                    admin_user=SimpleNamespace(id=1),
                )

        self.assertEqual(raised.exception.status_code, 404)
        self.assertIn("excluded", raised.exception.detail)
        send_email.assert_not_called()

    def test_below_threshold_alert_rejected_before_email_send(self):
        pref = make_preferences(min_severity="High")
        requested_alert = make_alert("ROOM-ANOMALY", "Medium")

        with (
            patch.object(alerts, "_get_or_create_preferences", return_value=pref),
            patch.object(
                alerts,
                "generate_smart_alerts",
                return_value={"alerts": [requested_alert]},
            ),
            patch.object(alerts, "send_transactional_email") as send_email,
        ):
            with self.assertRaises(HTTPException) as raised:
                alerts.dispatch_alert_email(
                    payload=alerts.AlertDispatchRequest(
                        alert_id="ROOM-ANOMALY",
                        dry_run=True,
                    ),
                    db=SimpleNamespace(),
                    admin_user=SimpleNamespace(id=1),
                )

        self.assertEqual(raised.exception.status_code, 404)
        send_email.assert_not_called()


if __name__ == "__main__":
    unittest.main()
