// A sample learners' edition: the hand-off mock-up's made-up February 2027 issue (no real people,
// schools or sources). Used by the tests, the page screenshots and the drafts preview.
import type { Learners } from './issue';

export const SAMPLE: Learners = {
  cover: {
    line: 'Robots on rhino patrol',
    deck: 'How sensors, drones and young coders are helping rangers protect wildlife'
  },
  note: 'Welcome to the first issue of The Build, your monthly magazine about robots, coding and the people who make things. Read it in the app, print it as a booklet, or share it with your class. It is free, every month.',
  news: [
    {
      place: 'South Africa',
      headline: 'More schools start Coding and Robotics',
      body: 'More schools now teach the subject from Grade R to Grade 9.',
      source: '[news outlet], Jan 2027'
    },
    {
      place: 'Kenya',
      headline: 'A weather station from old tins',
      body: 'Secondary learners built one from recycled parts and share its readings with farmers.',
      source: '[news outlet], Jan 2027'
    },
    {
      place: 'Space',
      headline: 'Stars being born, far away',
      body: 'A space telescope photographed a galaxy 13 billion light years from Earth.',
      source: '[space agency], Jan 2027'
    },
    {
      place: 'Antarctica',
      headline: 'Robots swim under the ice',
      body: 'Underwater robots measure how fast the ice is melting.',
      source: '[science magazine], Dec 2026'
    }
  ],
  did: {
    headline: 'They built it, and it worked',
    standfirst: 'Three teams who turned an idea into something real this summer.',
    items: [
      {
        kicker: 'Gold · National Science Expo',
        headline: 'Taps that switch themselves off',
        body: 'A Grade 8 team at [school], Western Cape, built a sensor that closes a tap left running. It won gold.',
        source: '[news outlet], Dec 2026 · team and school only',
        learners: []
      },
      {
        kicker: 'World finals',
        headline: 'From Limpopo to the world stage',
        body: 'The robotics team of [school], Limpopo, won the national round and goes to the international final in May.',
        source: '[organiser], Jan 2027 · team and school only',
        learners: []
      },
      {
        kicker: 'Around the world',
        headline: 'A hand made for less than R500',
        body: 'Teenagers in [country] designed a working hand from 3D-printed parts and fishing line.',
        source: '[news outlet], Jan 2027',
        learners: []
      }
    ]
  },
  maker: {
    name: 'Lerato builds farming robots',
    job: 'A mechatronics engineer, 26, whose small robots test soil and water crops. She started in a school robotics club.',
    quote: 'Break it, fix it, write down what you learned.'
  },
  story: {
    headline: 'Robots on rhino patrol',
    standfirst:
      'Reserves are huge and the nights are dark. Sensors, drones and young coders are giving rangers a new pair of eyes.',
    byline: 'Words: The Build team',
    body: 'A rhino is easy to see in the day and almost impossible to find at night. Reserves are huge, some bigger than a city, and most trouble happens in the dark.\n\nFor years, rangers walked or drove for hours with torches. Now machines that never get tired help them watch.',
    steps: [
      { title: 'Sense', body: 'A camera that sees heat spots a warm body, even in the dark.' },
      { title: 'Send', body: "A small radio sends an alert to the rangers' phones." },
      {
        title: 'Act',
        body: 'The light at the ranger station turns from green to amber, then red. A ranger checks the map and goes. The machine never decides; people do.'
      }
    ],
    quote: 'The sensor watches all night, so the rangers can rest between patrols.',
    source: '[news outlet] and [conservation group], Jan 2027',
    links: [
      { label: 'Lessons › Rhino patrol', href: '/lessons/' },
      { label: "Lab › A traffic light, like the station's", href: '/lab/' }
    ]
  },
  robot: {
    headline: 'One car, three ways to drive it',
    standfirst:
      'Every robot engineer starts with a box on wheels. Here is what is really going on inside yours.',
    labels: ['micro:bit', 'Distance sensor', 'Motor + wheels'],
    articles: [
      {
        level: 'starter',
        headline: 'Make it move',
        body: 'A motor is a spinning magnet. Send electricity in and the shaft turns; flip the wires and it turns the other way. Big wheels go further with every turn, small wheels climb better. Engineers call that trade-off gearing.',
        fact: "Your car's motor spins about 200 times a minute."
      },
      {
        level: 'pro',
        headline: 'Give it eyes',
        body: 'A distance sensor works like a bat. It sends out a click of sound too high for you to hear, waits for the echo and works out how far away the wall is. Parking sensors and robot vacuums do exactly this.',
        fact: 'Sound travels about 343 metres every second.'
      },
      {
        level: 'expert',
        headline: 'Let it think',
        body: 'Blocks show you the idea; Python lets you say it exactly. A loop repeats, an if decides, and a variable remembers. With those three, your car can drive a square, time each side and tell you its speed.',
        fact: 'The first robot programs were punched into paper tape.'
      }
    ],
    link: {
      label: 'Lessons › The cardboard car · choose Starter, Pro or Expert',
      href: '/lessons/'
    }
  },
  missions: [
    {
      world: 'dark-tunnel',
      level: 'starter',
      gears: 1,
      title: 'The lights are out',
      story:
        'Drive into the tunnel and stop inside it before 20 seconds run out. No peeking: in the dark, only your timing counts.',
      record: 'Fastest stop: Sparks, 0:06.2'
    },
    {
      world: 'art-floor',
      level: 'starter',
      gears: 1,
      title: 'Draw with your car',
      story:
        "Put the pen down and draw the first letter of your name, or a star like this one. The neatest drawing appears in next month's issue.",
      record: 'Best this month: a 5-point star'
    },
    {
      world: 'grid-delivery',
      level: 'pro',
      gears: 2,
      title: 'The seed run',
      story:
        'Get the seed to the garden in B3 without splashing through the puddle, then drive home to the farm. Plan it on the grid first.',
      record: 'Record to beat: Bolts, 0:31.8'
    },
    {
      world: 'bump-maze',
      level: 'expert',
      gears: 3,
      title: 'Escape, gently',
      story:
        'Find the way out using only your whiskers. Every wall touch costs points. Can you get out with none?',
      record: 'Fewest touches: Rhinos, 2'
    }
  ],
  winners: {
    title: 'Rhino Patrol',
    places: [
      { team: 'Rhinos', result: '0:12.39' },
      { team: 'Bolts', result: '0:12.80' },
      { team: 'Sparks', result: '0:13.36' }
    ]
  },
  coming: [
    { date: '2027-02-14', what: 'Rhino Patrol Challenge', ours: true },
    { date: '2027-03-07', what: 'Line Follow Challenge', ours: true },
    { date: '2027-03-22', what: 'Science expo heats, KZN', ours: false },
    { date: '2027-04-05', what: 'Girls in robotics day', ours: false }
  ],
  back: {
    quiz: [
      { q: 'Which sensor helps a robot stop before a wall?', a: 'A distance sensor' },
      { q: 'What does a heat camera spot in the dark?', a: 'Warm bodies' },
      { q: 'In Python, what does while True: do?', a: 'Repeats code forever' }
    ],
    bug: {
      code: 'while True:\n    drive_forward()\n    if distance() > 10:\n        stop()',
      question: 'The car stops before it moves. Why?',
      answer: '> should be <. The car stops whenever the wall is far away.'
    },
    teaser: {
      headline: 'Robots that grow food',
      deck: 'Plus the March missions, and the best builds you sent us. Out on 1 March.'
    }
  }
};
