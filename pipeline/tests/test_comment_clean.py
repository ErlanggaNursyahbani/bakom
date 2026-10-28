from bakom_pipeline import comment_clean as cc


def row(i, text, author="a", post=1, likes=0, cls=None, rule=None):
    label = {"class": cls, **({"rule": rule} if rule else {})} if cls else None
    return {"id": i, "post_id": post, "author_hash": author, "text": text, "likes": likes,
            "provenance": {"label": label} if label else {}}


def ids(rows):
    return [r["id"] for r in rows]


def test_normalise_folds_case_urls_mentions_and_repeats():
    assert cc.normalise("MANTAAAP Pak!! @budi https://x.co/1 #mbg") == "mantap pak"
    assert cc.normalise("🔥🔥🔥") == ""


def test_empty_emoji_and_short_are_dropped():
    rows = [row(1, ""), row(2, None, "b"), row(3, "🔥😡👍", "c"), row(4, "ok", "d"), row(5, "wkwk", "e"),
            row(6, "Bohong semua", "f")]
    kept, why = cc.clean_report(rows)
    assert ids(kept) == [5, 6]
    assert why["empty"] == 3 and why["short"] == 1 and why["in"] == 6 and why["kept"] == 2


def test_labelled_i_and_b_are_dropped_and_rule_reasons_kept():
    rows = [row(1, "Harga beras naik terus", cls="K"), row(2, "Follow akun saya ya kak", "b", cls="B"),
            row(3, "Selamat ulang tahun bro", "c", cls="I"), row(4, "....", "d", cls="I", rule="empty")]
    kept, why = cc.clean_report(rows)
    assert ids(kept) == [1]
    assert why["labelled_B"] == 1 and why["labelled_I"] == 1 and why["empty"] == 1


def test_exact_and_near_duplicates_keep_the_most_liked_copy():
    rows = [row(1, "Pemerintah harus tanggung jawab!", "a", likes=1),
            row(2, "pemerintah harus tanggung jawab", "b", likes=9),       # same text, normalised
            row(3, "Pemerintah harus tanggung jawabb!!", "a", likes=0),    # near-identical (typo)
            row(5, "Pemerintah harus tanggung jawab sekarang", "b"),       # near-identical (one word added)
            row(4, "Pemerintah tidak perlu tanggung jawab", "c")]          # different meaning stays
    kept, why = cc.clean_report(rows, per_account=10)
    assert ids(kept) == [2, 4] and why["duplicate"] == 3 and why["template"] == 0
    assert not cc._same(cc.normalise("komentar nomor satu soal asap"), cc.normalise("komentar nomor dua soal asap"))


def test_template_from_many_accounts_is_class_b_and_all_copies_go():
    text = "Dukung terus program MBG, Indonesia emas 2045!"
    rows = [row(i, text + (" " * i), f"acc{i}", post=i) for i in range(1, 5)] + [row(9, "MBG telat lagi di sekolah", "z")]
    kept, why = cc.clean_report(rows)
    assert ids(kept) == [9] and why["template"] == 4
    assert cc.templates(rows) == {1, 2, 3, 4}


def test_per_account_cap_across_the_issue_keeps_most_liked():
    texts = ["Satu komentar tentang banjir", "Dua hal yang perlu dibenahi", "Tiga kali janji tidak ditepati",
             "Empat tahun tidak ada perubahan", "Lima menteri diam saja"]
    rows = [row(i, t, "same", post=i, likes=i) for i, t in enumerate(texts, 1)]
    kept, why = cc.clean_report(rows, per_account=3)
    assert ids(kept) == [3, 4, 5] and why["per_account"] == 2


def test_per_post_cap_keeps_most_liked_in_input_order():
    rows = [row(i, f"komentar nomor {w} soal asap", f"u{i}", post=7, likes=likes)
            for i, (w, likes) in enumerate([("satu", 5), ("dua", 1), ("tiga", 8), ("empat", 3)], 1)]
    kept, why = cc.clean_report(rows, per_post=2)
    assert ids(kept) == [1, 3] and why["per_post"] == 2
    assert ids(cc.clean(rows, per_post=2)) == [1, 3]


def test_reasons_add_up():
    rows = [row(1, ""), row(2, "Bagus sekali programnya", "b"), row(3, "Bagus sekali programnya", "b", cls="P")]
    _, why = cc.clean_report(rows)
    assert why["in"] == why["kept"] + sum(why[k] for k in cc.REASONS)
