"""Тести AI-шару: агент, права, скарга, vision, RAG.

Головна вимога до цих тестів — **жоден з них не повинен залежати від мережі
чи API-ключа**. Усі вони перевіряють детерміновані фолбеки, бо саме вони
працюватимуть на сцені без інтернету.
"""
from __future__ import annotations

import pytest

from app.ai import agent, complaint, rag, rights, vision
from app.models.schemas import (
    ChatMessage,
    ChatRequest,
    ComplaintRequest,
    FlightStatus,
    Ticket,
)


def make_ticket(**overrides) -> Ticket:
    data = {
        "passenger_name": "HRECHKOVSKYI/IVAN",
        "pnr": "DEMO123",
        "flight_iata": "W62269",
        "airline_iata": "W6",
        "from": "BUD",
        "to": "LTN",
        "date": "2026-11-28",
        "seat": "12A",
        "schengen": False,
    }
    data.update(overrides)
    return Ticket(**data)


def make_flight(**overrides) -> FlightStatus:
    data = {
        "flight_iata": "W62269",
        "status": "cancelled",
        "scheduled_dep": "2026-11-28T15:40",
        "estimated_dep": "2026-11-28T15:40",
        "delay_min": 0,
        "gate": "A12",
        "terminal": "2A",
        "source": "mock",
        "updated_at": "2026-11-28T12:00:00",
    }
    data.update(overrides)
    return FlightStatus(**data)


# --- EU261: суми ---------------------------------------------------------
class TestCompensation:
    @pytest.mark.parametrize(
        "distance,intra_eu,expected",
        [
            (214.0, True, 250),      # BUD–VIE
            (1500.0, True, 250),     # рівно на межі
            (1501.0, False, 400),    # трохи далі, поза ЄС
            (1491.0, False, 250),    # BUD–LTN
            (2500.0, True, 400),     # усередині ЄС понад 1500
            (4000.0, False, 600),    # далекий рейс
        ],
    )
    def test_eu261_tiers(self, distance, intra_eu, expected):
        assert rights.compensation_eur(distance, intra_eu) == expected

    def test_intra_eu_always_400_when_long(self):
        # 2000 км усередині ЄС -> 400, хоча це < 3500
        assert rights.compensation_eur(2000, True) == 400


# --- EU261: рішення ------------------------------------------------------
class TestRightsDecision:
    def test_cancelled_flight_is_eligible(self):
        result = rights.get_rights("W62269", flight=make_flight(), ticket=make_ticket())
        assert result.compensation_eur == 250
        assert result.care, "при скасуванні допомога належить завжди"
        assert any("261" in s.title for s in result.sources)

    def test_long_delay_is_eligible(self):
        flight = make_flight(status="delayed", delay_min=200)
        result = rights.get_rights("W62269", flight=flight, ticket=make_ticket())
        assert result.compensation_eur == 250
        assert "200" in result.summary

    def test_short_delay_is_not_eligible(self):
        flight = make_flight(status="delayed", delay_min=45)
        result = rights.get_rights("W62269", flight=flight, ticket=make_ticket())
        assert result.compensation_eur is None
        # але допомога за 45 хв ще не належить (поріг — 2 години)
        assert result.care == []

    def test_on_time_flight_has_no_compensation(self):
        flight = make_flight(status="scheduled", delay_min=0)
        result = rights.get_rights("W62269", flight=flight, ticket=make_ticket())
        assert result.compensation_eur is None
        assert "за розкладом" in result.summary

    def test_always_lists_extraordinary_circumstances(self):
        result = rights.get_rights("W62269", flight=make_flight(), ticket=make_ticket())
        joined = " ".join(result.conditions).lower()
        assert "надзвичайні обставини" in joined
        assert "технічна несправність" in joined

    def test_never_returns_none_summary(self):
        result = rights.get_rights("XX9999")
        assert isinstance(result.summary, str) and result.summary

    def test_delay_inferred_from_timestamps(self):
        # delay_min відсутній — рахуємо з різниці часів
        flight = make_flight(
            status="delayed", delay_min=None,
            scheduled_dep="2026-11-28T15:40", estimated_dep="2026-11-28T19:10",
        )
        result = rights.get_rights("W62269", flight=flight, ticket=make_ticket())
        assert result.compensation_eur == 250


# --- Скарга --------------------------------------------------------------
class TestComplaint:
    def test_cancelled_complaint_mentions_amount_and_pnr(self):
        result = complaint.write_complaint(
            ComplaintRequest(ticket=make_ticket(), flight=make_flight(), lang="uk")
        )
        assert "250" in result.body
        assert "DEMO123" in result.body
        assert "W62269" in result.body
        assert "261/2004" in result.body or "261" in result.body

    def test_uses_known_airline_email(self):
        result = complaint.write_complaint(
            ComplaintRequest(ticket=make_ticket(), flight=make_flight(), lang="uk")
        )
        assert result.to_email == "customer.relations@wizzair.com"

    def test_unknown_airline_has_no_email_but_still_writes(self):
        ticket = make_ticket(airline_iata="ZZ")
        result = complaint.write_complaint(
            ComplaintRequest(ticket=ticket, flight=make_flight(), lang="uk")
        )
        assert result.to_email is None
        assert len(result.body) > 200

    def test_grammar_reason_is_accusative(self):
        # «Рейс зазнав скасування», не «скасування рейсу»
        result = complaint.write_complaint(
            ComplaintRequest(ticket=make_ticket(), flight=make_flight(), lang="uk")
        )
        assert "зазнав скасування" in result.body
        assert "зазнав скасування рейсу" not in result.body

    def test_details_are_included(self):
        result = complaint.write_complaint(
            ComplaintRequest(
                ticket=make_ticket(), flight=make_flight(), lang="uk",
                details="Представник відмовився допомогти",
            )
        )
        assert "Представник відмовився допомогти" in result.body

    def test_subject_contains_flight_and_pnr(self):
        result = complaint.write_complaint(
            ComplaintRequest(ticket=make_ticket(), flight=make_flight(), lang="uk")
        )
        assert "W62269" in result.subject
        assert "DEMO123" in result.subject


# --- Чат-агент -----------------------------------------------------------
class TestAgentIntents:
    @pytest.mark.parametrize(
        "message,expected",
        [
            ("де аптека?", "pharmacy"),
            ("хочу поїсти", "food"),
            ("де туалет", "toilet"),
            ("скільки йти до гейта", "route"),
            ("що робити якщо рейс скасували", "rights"),
            ("як доїхати до центру", "transport"),
            ("де переночувати", "hotel"),
            ("скільки часу закладати", "timing"),
            ("де банкомат", "atm"),
        ],
    )
    def test_detects_intent(self, message, expected):
        assert expected in agent.detect_intents(message)

    def test_unknown_message_gets_helpful_fallback(self):
        result = agent.answer(ChatRequest(message="привіт як справи"))
        assert result.confidence == "low" or len(result.answer) > 20
        assert isinstance(result.answer, str)


class TestAgentAnswers:
    def test_pharmacy_answer_has_route_action(self):
        result = agent.answer(ChatRequest(message="де аптека?"))
        types = [action.type for action in result.actions]
        assert "show_route" in types
        assert "аптек" in result.answer.lower()

    def test_food_answer_lists_places(self):
        result = agent.answer(ChatRequest(message="де поїсти?"))
        types = [action.type for action in result.actions]
        assert "show_places" in types or "show_route" in types
        lowered = result.answer.lower()
        assert any(word in lowered for word in ["coffee", "food", "burger", "negroni", "їсти"])

    def test_rights_question_opens_disruption_screen(self):
        result = agent.answer(ChatRequest(message="що робити якщо рейс скасували?"))
        screens = [
            action.screen for action in result.actions if action.type == "open_screen"
        ]
        assert "disruption" in screens

    def test_hypothetical_rights_does_not_claim_flight_cancelled(self):
        # рейс за розкладом, але питання гіпотетичне
        flight = make_flight(status="scheduled", delay_min=0)
        result = agent.answer(
            ChatRequest(message="що буде якщо скасують рейс?", flight=flight)
        )
        assert "якщо рейс скасують" in result.answer.lower()

    def test_route_without_position_asks_for_location(self):
        result = agent.answer(ChatRequest(message="як дійти до гейта?"))
        assert "де я" in result.answer.lower() or "де ви" in result.answer.lower()

    def test_route_with_position_gives_distance(self):
        result = agent.answer(
            ChatRequest(message="скільки йти до гейта A12?", location_node="security")
        )
        assert "м" in result.answer
        assert any(a.type == "show_route" for a in result.actions)

    def test_transport_mentions_100e_and_price(self):
        result = agent.answer(ChatRequest(message="як доїхати до центру?"))
        assert "100E" in result.answer
        assert "2 500" in result.answer or "2500" in result.answer

    # --- регресії, знайдені під час ручної перевірки ------------------

    def test_city_question_is_not_terminal_route(self):
        """«як дістатись до центру» — це транспорт, а не маршрут терміналом."""
        intents = agent.detect_intents("як дістатись до центру?")
        assert "transport" in intents
        assert "route" not in intents

    def test_terminal_question_keeps_route_intent(self):
        """Але «як дійти до гейта» лишається маршрутом."""
        intents = agent.detect_intents("як дійти до гейта A1?")
        assert "route" in intents

    def test_route_answer_has_no_rag_timing_noise(self):
        """Маршрут рахує граф — жодних статей бази знань у відповіді."""
        result = agent.answer(
            ChatRequest(message="скільки йти до гейта A1?", location_node="security")
        )
        assert "Довідка" not in result.answer
        assert result.sources == []

    def test_gate_from_ticket_is_destination_not_origin(self):
        """Гейт із квитка не можна вважати місцем, де стоїть пасажир."""
        flight = make_flight(status="scheduled", gate="A2")
        result = agent.answer(
            ChatRequest(message="скільки йти до мого гейта?", flight=flight)
        )
        assert "де я" in result.answer.lower() or "де ви" in result.answer.lower()

    def test_unknown_gate_is_reported_honestly(self):
        """Гейта немає в схемі — кажемо прямо, без вигаданого маршруту."""
        flight = make_flight(status="scheduled", gate="Z99")
        result = agent.answer(
            ChatRequest(
                message="скільки йти до мого гейта?", flight=flight, location_node="security"
            )
        )
        assert "немає" in result.answer.lower()
        assert not any(a.type == "show_route" for a in result.actions)

    def test_sources_are_unique(self):
        """Один документ може дати кілька чанків — джерело показуємо раз."""
        result = agent.answer(ChatRequest(message="скільки часу закладати на аеропорт?"))
        titles = [source.title for source in result.sources]
        assert len(titles) == len(set(titles))

    def test_flight_status_is_reported(self):
        flight = make_flight(status="delayed", delay_min=45)
        result = agent.answer(ChatRequest(message="мій рейс", flight=flight))
        assert "45" in result.answer
        assert "затримано" in result.answer.lower()

    def test_uses_ticket_name_in_greeting(self):
        result = agent.answer(
            ChatRequest(message="де туалет?", ticket=make_ticket())
        )
        assert "Hrechkovskyi" in result.answer or "Ivan" in result.answer

    def test_history_does_not_break(self):
        result = agent.answer(
            ChatRequest(
                message="де аптека?",
                history=[
                    ChatMessage(role="user", content="привіт"),
                    ChatMessage(role="assistant", content="вітаю"),
                ],
            )
        )
        assert result.answer

    def test_empty_message_is_handled(self):
        result = agent.answer(ChatRequest(message="   "))
        assert result.confidence == "low"
        assert "запитання" in result.answer.lower()

    def test_answer_always_has_some_text(self):
        for message in ["де кава", "аптека", "гейт", "права", "готель", "abc"]:
            result = agent.answer(ChatRequest(message=message))
            assert result.answer.strip(), f"порожня відповідь на «{message}»"


# --- RAG ----------------------------------------------------------------
class TestRag:
    def test_knowledge_base_is_not_empty(self):
        stats = rag.stats()
        assert stats["documents"] >= 5
        assert stats["chunks"] >= stats["documents"]

    @pytest.mark.parametrize(
        "query,needle",
        [
            ("де аптека", "аптек"),
            ("автобус до центру", "100e"),
            ("скасований рейс компенсація", "261"),
            ("курити", "куріння"),
            ("камера схову", "схову"),
        ],
    )
    def test_retrieves_relevant_document(self, query, needle):
        results = rag.retrieve(query, k=3)
        assert results, f"нічого не знайдено для «{query}»"
        combined = " ".join(item["text"] for item in results).lower()
        assert needle in combined

    def test_scores_are_sorted(self):
        results = rag.retrieve("де поїсти", k=4)
        scores = [item["score"] for item in results]
        assert scores == sorted(scores, reverse=True)

    def test_nonsense_query_returns_empty(self):
        assert rag.retrieve("zzzqqq xxxyyy") == []

    def test_snippet_does_not_break_words(self):
        text = "# Заголовок\n\n" + "Дуже довге речення про аптеку. " * 40
        result = rag.snippet(text, "аптека", max_chars=200)
        assert len(result) <= 220
        assert "аптек" in result

    def test_snippet_strips_markdown(self):
        result = rag.snippet("# Куріння\n\n**Курити заборонено** в терміналі.", "курити")
        assert "#" not in result
        assert "**" not in result


# --- Vision -------------------------------------------------------------
class TestVision:
    def test_empty_image_returns_no_node(self):
        result = vision.locate(b"")
        assert result.node_id is None
        assert result.confidence == "low"

    def test_signs_are_loaded(self):
        assert len(vision.sign_nodes()) >= 10

    @pytest.mark.parametrize(
        "text,expected_node",
        [
            ("A2", "gate_a2"),
            ("GATE A4", "gate_a4"),
            ("B3", "gate_b3"),
            ("SECURITY", "security"),
            ("PATIKA", "pharm_n"),
            ("CSOMAGMEGORZO", "lug_n"),
            ("PASSPORT CONTROL", "passport"),
        ],
    )
    def test_matches_known_signs(self, text, expected_node):
        node_id, score = vision.match_text(text)
        assert node_id == expected_node
        assert score >= vision.HIGH

    def test_fuzzy_tolerates_noise(self):
        node_id, score = vision.match_text("  gate   a2  ")
        assert node_id == "gate_a2"

    def test_unknown_text_is_not_matched(self):
        node_id, score = vision.match_text("ЗОВСІМ ІНШИЙ НАПИС 12345")
        assert node_id is None or score < vision.MEDIUM

    def test_node_maps_to_place(self):
        place_id = vision._place_for_node("gate_a2")
        assert place_id == "gate_a2"

    def test_stats_shape(self):
        stats = vision.stats()
        assert stats["signs"] >= 10
        assert "with_place" in stats
