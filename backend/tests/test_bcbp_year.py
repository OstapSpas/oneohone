"""BCBP has only the day of the year: the year is the one closest to today."""
from datetime import date

from app.services import bcbp


def test_upcoming_flight_keeps_this_year(monkeypatch):
    monkeypatch.setattr(bcbp, "TICKET_YEAR", None)
    assert bcbp.guess_year("340", ref=date(2026, 12, 1)) == 2026


def test_january_flight_scanned_in_december_is_next_year(monkeypatch):
    monkeypatch.setattr(bcbp, "TICKET_YEAR", None)
    assert bcbp.guess_year("015", ref=date(2026, 12, 1)) == 2027


def test_december_flight_scanned_in_january_is_last_year(monkeypatch):
    monkeypatch.setattr(bcbp, "TICKET_YEAR", None)
    assert bcbp.guess_year("364", ref=date(2027, 1, 3)) == 2026


def test_works_beyond_the_hackathon_year(monkeypatch):
    monkeypatch.setattr(bcbp, "TICKET_YEAR", None)
    assert bcbp.guess_year("100", ref=date(2029, 3, 1)) == 2029


def test_ticket_year_pins_the_year(monkeypatch):
    monkeypatch.setattr(bcbp, "TICKET_YEAR", 2026)
    assert bcbp.guess_year("015", ref=date(2030, 6, 1)) == 2026
