"""Shipment tracking adapter with a clearly identified seeded event dataset."""

from typing import Any, Dict, List, Protocol

from app.tools.orders import validate_identifier

# Clearly identified seeded dataset for initial development/hackathon demos.
# Replace SeededShipmentTrackingAdapter with a live carrier API adapter in production.
SEEDED_SHIPMENT_EVENTS: Dict[str, List[Dict[str, Any]]] = {
    "TRK-1001": [
        {
            "tracking_number": "TRK-1001",
            "timestamp": "2026-12-05T08:15:00Z",
            "location": "Memphis Hub, TN",
            "status": "picked_up",
            "details": "Package received by carrier at origin facility.",
            "source": "seeded_dataset",
        },
        {
            "tracking_number": "TRK-1001",
            "timestamp": "2026-12-06T14:40:00Z",
            "location": "Chicago Sort Facility, IL",
            "status": "delayed",
            "details": "Weather delay reported; package held at regional sort hub.",
            "source": "seeded_dataset",
        },
    ],
    "TRK-1002": [
        {
            "tracking_number": "TRK-1002",
            "timestamp": "2026-12-07T09:00:00Z",
            "location": "Austin Depot, TX",
            "status": "out_for_delivery",
            "details": "Package loaded onto local delivery vehicle.",
            "source": "seeded_dataset",
        }
    ],
    "TRK-1003": [
        {
            "tracking_number": "TRK-1003",
            "timestamp": "2026-12-04T11:20:00Z",
            "location": "Newark Terminal, NJ",
            "status": "exception",
            "details": "Damaged outer packaging reported during transit inspection.",
            "source": "seeded_dataset",
        }
    ],
    "TRK-1042": [
        {
            "tracking_number": "TRK-1042",
            "timestamp": "2026-12-05T07:30:00Z",
            "location": "Dallas Fulfillment Center, TX",
            "status": "picked_up",
            "details": "Demo shipment picked up by carrier.",
            "source": "seeded_dataset",
        },
        {
            "tracking_number": "TRK-1042",
            "timestamp": "2026-12-06T16:45:00Z",
            "location": "Louisville Air Hub, KY",
            "status": "delayed",
            "details": "Linehaul weather delay and customs/routing hold; revised ETA +48 hours.",
            "source": "seeded_dataset",
        },
    ],
}


class ShipmentTrackingAdapter(Protocol):
    """Interface for shipment tracking adapters."""

    def get_events(self, tracking_number: str) -> Dict[str, Any]:
        """Fetch shipment tracking events for a tracking number."""
        ...


class SeededShipmentTrackingAdapter:
    """Seeded shipment tracking adapter, replaceable by a real carrier API client."""

    adapter_name = "seeded_shipment_adapter"

    def get_events(self, tracking_number: str) -> Dict[str, Any]:
        """Return seeded shipment events for the validated tracking number."""
        validated = validate_identifier(tracking_number, "tracking_number")
        events = SEEDED_SHIPMENT_EVENTS.get(validated, [])
        return {
            "found": len(events) > 0,
            "tracking_number": validated,
            "events": [dict(event) for event in events],
            "adapter": self.adapter_name,
            "seeded": True,
            "error": None if events else f"No seeded events for tracking '{validated}'.",
        }
