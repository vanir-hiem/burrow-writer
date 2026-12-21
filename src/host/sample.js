'use strict';
// The sample novel, so there is something to look around in.
const MAP = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 600" font-family="Georgia,serif"><rect width="900" height="600" fill="#efe4c8"/>
<path d="M0 0h900v90C780 150 760 60 640 120S520 60 400 110 180 40 0 130z" fill="#c9d3a4"/><path d="M0 600V470c140-50 230 40 380 0s240 40 330-10 130-20 190-40v180z" fill="#c9d3a4"/>
<path d="M0 130C180 40 280 160 400 110s120-50 240 10 140 30 260-50v350c-60 20-100-10-190 40s-180 50-330 10S140 420 0 470z" fill="#a9cbd8"/>
<g fill="none" stroke="#7fa9ba" stroke-width="2"><path d="M40 190c150-60 250 60 380 20s140-20 230 20 130 20 210-10"/><path d="M40 410c150-40 230 30 360 0s200 30 300-15 110-15 160-25"/></g>
<g stroke="#d9c79c" fill="none"><path d="M60 310C250 280 640 330 860 290" stroke-width="16"/><path d="M430 170C440 260 440 360 420 440" stroke-width="12"/></g>
<g fill="#7a3b2e" stroke="#4d2219" stroke-width="2"><path d="M180 240h44v34h-44zM250 238h36v34h-36zM315 246h50v30h-50zM490 250h40v34h-40zM560 252h48v32h-48zM640 250h36v32h-36zM200 336h50v32h-50zM290 338h38v30h-38zM500 340h52v34h-52zM690 330h44v32h-44z"/></g>
<path d="M455 180h46v40h-46zM470 180l8-44 8 44z" fill="#33415c" stroke="#1d2536" stroke-width="2"/><path d="M600 338h40v32h-40z" fill="#ffd257" stroke="#4d2219" stroke-width="3"/>
<g fill="#33281a"><text x="450" y="50" text-anchor="middle" font-size="34" font-weight="700">Old Harrow, before the lake</text><text x="514" y="190" font-size="22">Church</text><text x="70" y="288" font-size="20" font-style="italic">Main Street</text><text x="592" y="396" font-size="20" font-weight="700">PELL</text><text x="640" y="560" font-size="20" font-style="italic">High road to Dayton</text></g></svg>`;

module.exports = { title: 'Low Water', author: 'Marisol Quade', color: '#233a80', target: 2500, chapters: [
  { title: 'The steeple', scenes: [
    { title: 'Eleven feet down', synopsis: 'June measures the lake. The church steeple shows for the first time in sixty years.', stage: 2, text: `By the second week of August the lake had dropped eleven feet, and the steeple came up out of it like a finger asking for quiet.

June Pell wrote the number on her arm because she had left the notebook in the truck. Eleven feet, two inches. Yesterday it had been ten and nine.

“That’s a church,” Teo said.

“That’s the *top* of a church.”

“So the rest of it’s still down there.” He was twelve and liked to be exact about things that frightened other people. “The doors and everything.”

June looked at the measuring post, and the brown stripe where the water used to be, and the place far out where a weathervane was turning. There was no wind. She counted the turns. She got to nine before it stopped.

* * *

Gran was at the sink when they came in, and she did not ask how far it had gone down. She asked whether they could see the bell.
` },
    { title: 'What Gran won’t say', synopsis: 'Dinner. Teo asks about Old Harrow. Gran leaves the table.', stage: 1, text: `They had cold chicken because it was too hot to stand near the stove. Teo waited until everyone’s mouth was full.

“Did you know anybody in the town?”

“I knew everybody in the town,” Gran said. “It was a small town.”

“Where did they go?”

Gran folded her napkin in half, and then in half again, until it would not fold any more. “Most of them went to Dayton,” she said, and carried her plate outside.
` }] },
  { title: 'Main Street', scenes: [
    { title: 'Walking out', synopsis: 'The mud is dry enough to cross. June and Teo walk to the first houses.', stage: 1, text: `The mud had cracked into plates, and the plates held. June went first. She tested each one with her heel, the way you test ice, and Teo stepped where she had stepped.

There was a road under it. You could feel the difference through your shoes.

“Forty-one,” June said.

“Forty-one what?”

“Steps.” She had not meant to say it out loud.
` },
    { title: 'The house with the lamp', synopsis: 'A house with Gran’s name on the letterbox. There is a lamp lit in the window.', stage: 1, text: `The letterbox said PELL in raised iron letters, and somebody had cleaned it.

Every other house on the street was the same colour, the flat grey of things that have been under water for a long time. This one was too. But the glass was in the windows, and behind the glass, on a table, there was a lamp.

It was lit.

“June,” Teo said, very quietly, “who pays the electric?”
` },
    { title: 'Someone at the door', synopsis: 'The door opens before they knock.', stage: 0, text: '' }] },
  { title: 'High water', scenes: [
    { title: 'Rain', synopsis: 'The forecast changes. They have until morning.', stage: 0, text: '' },
    { title: 'The bell', synopsis: 'Gran goes back.', stage: 0, text: '' }] }],
  notes: [
    { kind: 'people', title: `June Pell`, text: `Seventeen. Counts things when she is frightened: steps, turns, seconds. She has never told anyone that she does it.

Measures the lake every morning because her grandfather did. Writes on her arm when she forgets the notebook.

Wants: to be told the truth.
Won’t say: that she already knows most of it.` },
    { kind: 'people', title: `Teo`, text: `Twelve. June’s cousin, staying for the summer. Likes to be exact about things that frighten other people.

Asks the question everybody else is avoiding.` },
    { kind: 'people', title: `Gran`, text: `Ada Pell, eighty-one. Left Old Harrow the week before the water came. Folds things when she doesn’t want to answer.

Gran still pays an electric bill for a house under the lake.` },
    { kind: 'places', title: `Old Harrow`, text: `The town under the lake. One street, a church, about forty houses. Everything is the same flat grey, except the Pell house.` },
    { kind: 'places', title: `The measuring post`, text: `White paint, black numbers. The brown stripe shows where the water used to be.` },
    { kind: 'research', title: `Map of the town`, ext: 'svg', data: MAP, text: `Drawn from what Gran said at dinner. The Pell house is the yellow one.` },
    { kind: 'research', title: `Why the lake is dropping`, text: `A dry summer wouldn’t take eleven feet off a lake this size. The dam has to be letting water out as well.

So who opened it?` },
  ] };
