from bakom_pipeline import label_claude


def test_ask_keeps_valid_answers_only(monkeypatch):
    monkeypatch.setattr(label_claude, "_claude", lambda prompt: {"1": [2, 1], "2": [9, 1], "3": [3, 0]})
    rows = [{"id": i, "outlet": "x", "title": f"judul  {i}"} for i in (1, 2, 3)]
    assert label_claude._ask(rows) == [(1, 2, True), (3, 3, False)]
