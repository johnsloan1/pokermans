import { HostLine } from '../../components/Host';

const PLANNED = [
  { name: 'Boss battles', who: 'Pepper Jack', what: 'Quiz questions as a comic battle. Correct answers damage the boss; wrong answers bring explanations, never penalties.' },
  { name: 'The Gauntlet', who: 'Pepper Jack', what: 'Optional rising difficulty from your own subjects. Leave any time and keep everything earned.' },
  { name: 'Spot the Mistake, Match, Sequence, Diagram Labeler', who: 'Dr. Dill Pickles', what: 'More study formats from Milestone 2.' },
  { name: 'Expeditions & investigations', who: 'Brockoli', what: 'Optional map regions and evidence-based mysteries.' },
];

/** Planned features are labelled as planned. No dead buttons. */
export function Challenges() {
  return (
    <div>
      <h1>Challenges</h1>
      <HostLine humanId="HUMAN-PEPPER" screen="boss_battle" pose="pose1" />
      <p className="notice info">Nothing here is built yet. Challenges will always be optional ways to practise the same questions, never gates.</p>
      <ul className="grid-2" style={{ listStyle: 'none', padding: 0 }}>
        {PLANNED.map((p) => <li key={p.name} className="panel"><h2>{p.name} <span className="chip">planned</span></h2><p className="small muted">Host: {p.who}</p><p>{p.what}</p></li>)}
      </ul>
    </div>
  );
}
