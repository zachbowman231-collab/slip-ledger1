# Visual upgrade (v50)

Nothing is live yet. It is all on the `visual-upgrade` branch. Before and after phone pictures are in `review/`, using made-up test bets.

## What changed

**Research**
- Sport, day, games and filters are one row of chips that stays at the top while you scroll.
- Pick cards are one per row: big jersey, big hit %, a last-10 chart with the line drawn on it, and one reason. Tap More for the rest.
- A player opens as a full page with a team-color header, then the chart, with the Bet button pinned at the bottom. It slides up. Swipe down to go back to the same spot.
- One line ruler replaces +/-, the slider and the line bars. It still shows the hit rate at each line.
- Tonight has game tiles across the top. Tap one to see only that game's picks.
- Defense has stronger colors and puts the next games first. Tap a square to see the players it helps.

**Buttons and charts**
- Three button styles: gold to bet or add, dark for selected, outline for the rest. One tab style.
- Bet buttons show the line, plus the price when a sportsbook has posted one. They flip to a checkmark when added.
- One small chart style everywhere. The dots under Standouts are now small bars labeled like "9 of last 10".
- "PRA" on pick cards, and icons for defense, streak and injury.

**Bets and group**
- The slip bar sits above the nav with legs, odds and payout. Tap it to open the slip. Saving shows a quick checkmark.
- My bets look like tickets. Live bets have a thicker bar with the count, like "62 / 72 yards". Settled bets show what you won or lost.
- The leaderboard has a top three with bigger pictures, and arrows for who moved in the last 7 days.

**Feel**
- Bars grow in, hit % counts up and cards press down. All of it is off if the phone asks for reduced motion.
- Loading shapes match the real cards, and tab changes barely move the page.
- Empty and error screens say what happened and give one button.
- Dark mode contrast, small text and small buttons were fixed. Colors, spacing, type sizes and corners now live in one set of variables.

## 6 games or 3?

Not a bug. Players counts every game that day for one sport, including games that already started. Standouts only counts games that haven't started, because you can't bet the others. So 6 games with 3 already started shows as 6 and 3. I left the counting alone and made the labels clearer: Standouts says "3 left" and the Tonight tiles say "games left".

## Choices I made

- The +/- on closed player rows is gone. You change the line on the player page.
- The detail level sits behind the filter icon. The odds check and number alert are in the player page's Tools tab.
- On the Add page, prices are outlined and turn dark when picked. A whole board of gold would be too loud. Agree and Fade are outlined too.
- Picks under a game tile open the player. To agree or fade, go back to all games.
- Rank arrows show only when the period is longer than a week. They compare today with 7 days ago.
- The saved picks file now carries 10 recent games instead of 5, so the chart can fill in right away.
- Home got no new sections.

## Skipped or not checked

- No step was skipped.
- I tested in Safari's engine on a computer, not on a real iPhone. Try the swipe to close and the slip bar on yours.
- Live progress bars were tested with made-up live numbers, not a real game.
- The small tags on the player page look shorter than 44px, but the area you can tap is 44px.

## Tests

- The same test as `check.yml` passed after every batch. The last run passed 43 of 43 in Chrome and in Safari's engine. I added two checks: opening and closing a player, and saving from the slip bar.
- Every main screen was opened in light and dark, with no errors. Nothing is too wide at 320, 360 or 390px.
- The picks job gives the same picks, lines and percentages as the live version. Only the extra recent games are new.
- No changes to projections, grading, payouts or the database.

## How to publish

Say "publish", or run this:

```
git push origin visual-upgrade:release
```

GitHub runs the test first and only then updates the site.
