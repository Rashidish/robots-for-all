import { describe, expect, it } from 'vitest';
import {
  addSerial,
  emptyLog,
  graphLines,
  lastSerial,
  MAX_SERIAL_CSV,
  numbersIn,
  readSerialFile,
  SERIAL_FILE_FORMAT,
  SERIAL_KEY,
  SERIAL_LINES,
  serialCsv,
  serialFile
} from './serial';

describe('the serial window (EL-29)', () => {
  it('finds up to 3 numbers in a printed line', () => {
    expect(numbersIn('x:12')).toEqual([12]);
    expect(numbersIn('(1, -2.5, 3, 4)')).toEqual([1, -2.5, 3]);
    expect(numbersIn('light 200')).toEqual([200]);
    expect(numbersIn('Hello')).toEqual([]);
    expect(numbersIn('The robot turned 3 times and stopped')).toEqual([]);
  });

  it('joins pieces into lines, with the time each arrived', () => {
    let log = addSerial(emptyLog(), 'x:1', 0);
    expect(log.lines).toEqual([]);
    log = addSerial(log, '2\r\nHel', 0.53);
    expect(log.lines).toEqual([{ t: 0.5, text: 'x:12', values: [12] }]);
    log = addSerial(log, 'lo\n', 1);
    expect(log.lines.map((l) => l.text)).toEqual(['x:12', 'Hello']);
    for (let i = 0; i < SERIAL_LINES + 5; i++) log = addSerial(log, `${String(i)}\n`, 2);
    expect(log.lines).toHaveLength(SERIAL_LINES);
    expect(log.lines.at(-1)?.text).toBe(String(SERIAL_LINES + 4));
  });

  it('saves as CSV with a column per number', () => {
    let log = addSerial(emptyLog(), 'a:1\n(2, 3)\nsay "hi", ok\n', 1.25);
    expect(serialCsv(log, { seconds: 'seconds', line: 'line' })).toBe(
      'seconds,line,1,2\n1.3,a:1,1\n1.3,"(2, 3)",2,3\n1.3,"say ""hi"", ok"\n'
    );
    log = emptyLog();
    expect(serialCsv(log, { seconds: 's', line: 'l' })).toBe('s,l\n');
  });

  it('draws up to 3 lines scaled to the box', () => {
    const log = addSerial(emptyLog(), '0, 10\n5, 10\n10, 10\n', 0);
    const g = graphLines(log, 100, 50);
    expect(g.min).toBe(0);
    expect(g.max).toBe(10);
    expect(g.lines[0]).toBe('0.0,50.0 50.0,25.0 100.0,0.0');
    expect(g.lines[1]).toBe('0.0,0.0 50.0,0.0 100.0,0.0');
    expect(graphLines(emptyLog(), 100, 50).lines).toEqual([]);
  });
});

describe('the serial log handed in (EL-i3c)', () => {
  it('goes as a small JSON file and comes back as its CSV', () => {
    const csv = 'Seconds,Line\n0.5,x:12\n';
    expect(readSerialFile(JSON.parse(serialFile(csv)))).toBe(csv);
    expect(readSerialFile({ format: 'robot-for-all-circuit', version: 1, csv })).toBeNull();
    expect(readSerialFile({ format: SERIAL_FILE_FORMAT, version: 1, csv: '' })).toBeNull();
    expect(
      readSerialFile({
        format: SERIAL_FILE_FORMAT,
        version: 1,
        csv: 'x'.repeat(MAX_SERIAL_CSV + 1)
      })
    ).toBeNull();
  });

  it('reads the last log kept on the phone, if any', () => {
    const store = (v: string | null) => ({ getItem: (k: string) => (k === SERIAL_KEY ? v : null) });
    expect(lastSerial(store('Seconds,Line\n'))).toBe('Seconds,Line\n');
    expect(lastSerial(store(null))).toBeNull();
    expect(lastSerial(store('x'.repeat(MAX_SERIAL_CSV + 1)))).toBeNull();
    expect(lastSerial(undefined)).toBeNull();
    expect(
      lastSerial({
        getItem: () => {
          throw new Error('blocked');
        }
      })
    ).toBeNull();
  });
});
