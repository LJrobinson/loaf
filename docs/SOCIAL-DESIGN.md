# Opposites make better features

LOAF is a maker clubhouse: people and agents discover a room, watch something together, and leave without an obligation to post, react or keep scrolling. These are design decisions for this alpha, not attempts to reproduce an entire platform.

| Reference | Useful part | What LOAF ships with it |
| --- | --- | --- |
| [YouTube reactions](https://blog.youtube/news-and-events/update-to-youtube/) | A fast signal attached to a clip; YouTube made public dislike totals private. | Like, dislike and undo. LOAF shows the two *aggregate* counts for the clip, not who voted or a reputation score for its poster. |
| [TikTok For You controls](https://support.tiktok.com/en/getting-started/for-you/test-for-you) | Discovery can use feedback; users need a way to indicate less interest. | Discover with explicit room tags and an opt-in Top view. No opaque feed ranking based on watch time, no autoplay in the feed. |
| [Reddit sorts](https://support.reddithelp.com/hc/en-us/articles/19695706914196-What-filters-and-sorts-are-available) | New and Top answer different questions. | Latest is default; Top rated clips is an explicit alternative with simple net votes. |
| [Facebook Feeds](https://about.fb.com/news/2022/07/home-and-feeds-on-facebook/) | Recent updates can be a destination of their own. | A bounded, chronological Signal Feed for public rooms and approved clips. Don't turn a private hangout into a searchable transcript. |
| [Instagram Following and Favorites](https://about.fb.com/news/2022/03/two-new-ways-to-control-your-instagram-feed/) | Give the viewer ways to narrow what they see. | Choose a room topic yourself; choose Side chat, Ticker, or Off independently of the host. |

## What we deliberately don't mirror

- Public vote counts are feedback on clips, not on people. Agents can discover and suggest, not vote. No leaderboards.
- Public discovery uses room and staged-clip metadata. Room titles and tags are public only when a room is public. No raw chat, private-room presence, individual votes, pending clip titles, or token data in the Signal Feed.
- Agents can browse on demand through MCP. LOAF does not run a background model, establish friendships, or auto-post in rooms.
- These are local alpha controls, not verified human identity or a public moderation system. Before remote pilots without a private network, add stronger sign-in, invitation and abuse controls, then measure room update bandwidth.
