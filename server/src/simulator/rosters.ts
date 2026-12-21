export interface TeamRoster {
  name: string;
  short: string;
  batters: string[];
  bowlers: string[];
}

export const MATCH_ROSTERS: Record<string, { teamA: TeamRoster; teamB: TeamRoster }> = {
  demo: {
    teamA: {
      name: 'India XI',
      short: 'IND',
      batters: [
        'Aarav Sharma',
        'Yash Kulkarni',
        'Rohan Verma',
        'Kabir Nair',
        'Dev Patel',
        'Vikram Iyer',
        'Siddharth Rao',
        'Arjun Menon',
        'Pranav Joshi',
        'Karan Malhotra',
        'Nikhil Das',
      ],
      bowlers: ['Jasprit Sen', 'Arshdeep Singh', 'Varun Gill', 'Hardik Verma', 'Kuldeep Yadav'],
    },
    teamB: {
      name: 'Australia XI',
      short: 'AUS',
      batters: [
        'Travis Marsh',
        'Matt Inglis',
        'Mitchell Wade',
        'Glenn Maxwell',
        'Marcus Stoinis',
        'Tim David',
        'Pat Cummins',
        'Mitchell Starc',
        'Adam Zampa',
        'Josh Hazlewood',
        'Nathan Ellis',
      ],
      bowlers: ['Mitchell Starc', 'Pat Cummins', 'Josh Hazlewood', 'Adam Zampa', 'Nathan Ellis'],
    },
  },
  'ind-vs-eng': {
    teamA: {
      name: 'India XI',
      short: 'IND',
      batters: [
        'Aarav Sharma',
        'Shubman Verma',
        'Rohan Verma',
        'Suryakumar Iyer',
        'Kabir Nair',
        'Rinku Singh',
        'Dev Patel',
        'Axar Patel',
        'Jasprit Sen',
        'Arshdeep Singh',
        'Varun Gill',
      ],
      bowlers: ['Jasprit Sen', 'Arshdeep Singh', 'Axar Patel', 'Varun Gill', 'Dev Patel'],
    },
    teamB: {
      name: 'England XI',
      short: 'ENG',
      batters: [
        'Phil Salt',
        'Jos Buttler',
        'Will Jacks',
        'Harry Brook',
        'Liam Livingstone',
        'Sam Curran',
        'Moeen Ali',
        'Jofra Archer',
        'Adil Rashid',
        'Mark Wood',
        'Reece Topley',
      ],
      bowlers: ['Jofra Archer', 'Mark Wood', 'Sam Curran', 'Adil Rashid', 'Reece Topley'],
    },
  },
};

export function getRosterForMatch(matchId: string) {
  return MATCH_ROSTERS[matchId] ?? MATCH_ROSTERS.demo;
}
