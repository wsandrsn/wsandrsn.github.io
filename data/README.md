# data/

The fetch scripts in `scripts/` write here automatically every 6 hours:

- `github.json`, `goodreads.json`, `spotify.json`: what the page shows
- `media/`: downloaded book covers and playlist art, so visitors' browsers never contact those sites
- `heartbeat.txt`: appears only after 50 quiet days, to keep the schedule alive

No need to edit anything here by hand. To change what shows up, edit `config/site.toml`.
