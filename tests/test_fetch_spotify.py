import fetch_spotify


def test_parse_playlist_link_with_tracking_bits():
    link = "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc123"
    assert fetch_spotify.parse_link(link) == ("playlist", "37i9dQZF1DXcBWIGoYBM5M")


def test_parse_international_album_link():
    link = "https://open.spotify.com/intl-de/album/4aawyAB9vmqN3uQ7FjRGTy"
    assert fetch_spotify.parse_link(link) == ("album", "4aawyAB9vmqN3uQ7FjRGTy")


def test_rejects_other_links():
    assert fetch_spotify.parse_link("https://example.com/playlist/abc") is None
    assert fetch_spotify.parse_link("") is None
