/**
 * Simple client-side pattern matcher for What-If text queries.
 * ONLY fills form input fields for admin confirmation — never auto-runs calculations.
 */

const WORD_NUMBERS = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

function parseCountToken(raw) {
  if (!raw) return null;
  const lower = String(raw).trim().toLowerCase();
  if (/^\d+$/.test(lower)) return parseInt(lower, 10);
  return WORD_NUMBERS[lower] ?? null;
}

export function parseWhatIfQuery(text) {
  const input = String(text || '').trim();
  if (!input) {
    return { matched: false, fields: {}, summary: 'Enter a scenario query to fill inputs.' };
  }

  const lower = input.toLowerCase();

  // Pattern 1: "Add 3 new batches of 30 students" / "add 2 batches, 25 students each"
  const batchMatch = lower.match(
    /(?:add\s+)?(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:new\s+)?batch(?:es)?\s+(?:of|with|x|×)\s+(\d+)\s*(?:students?)?/i
  );
  if (batchMatch) {
    const newBatches = parseCountToken(batchMatch[1]);
    const batchSize = parseInt(batchMatch[2], 10);
    const fields = {
      scenario: 'Batch Expansion',
      new_batches: newBatches,
      batch_size: batchSize,
    };
    if (lower.includes('iot')) {
      fields.required_room_type = 'IoT Lab';
    } else if (lower.includes('drone')) {
      fields.required_room_type = 'Lab';
    } else if (lower.includes('computer')) {
      fields.required_room_type = 'Computer Lab';
    }
    const labSuffix = fields.required_room_type ? `, Lab type: ${fields.required_room_type}` : '';
    return {
      matched: true,
      fields,
      summary: `Detected Batch Expansion — Batches: ${newBatches}, Students/batch: ${batchSize}${labSuffix}. Review and confirm before running.`,
    };
  }

  // Pattern 2: "Add one 30-seat computer lab" / "add a 40 seat iot lab"
  const labMatch = lower.match(
    /(?:add\s+)?(?:(\d+|one|two|three|four|five|a|an)\s+)?(\d+)[\s-]*seat(?:s|er)?\s+(computer\s+lab|iot\s+lab|drone\s+lab|lab)/i
  );
  if (labMatch) {
    const capacity = parseInt(labMatch[2], 10);
    const rawType = labMatch[3].replace(/\s+/g, ' ').trim();
    const roomType = rawType.includes('iot')
      ? 'IoT Lab'
      : rawType.includes('drone')
        ? 'Lab'
        : rawType.includes('computer')
          ? 'Computer Lab'
          : 'Lab';
    return {
      matched: true,
      fields: {
        scenario: 'Infrastructure Capital Expansion',
        new_room_capacity: capacity,
        new_room_type: roomType,
      },
      summary: `Detected Add a Lab — Seats: ${capacity}, Lab type: ${roomType}. Review and confirm before running.`,
    };
  }

  // Pattern 3: Outage
  if (lower.includes('outage') || lower.includes('maintenance')) {
    return {
      matched: true,
      fields: {
        scenario: 'Faculty & Room Constraints',
      },
      summary: 'Detected Room Outage scenario. Review inputs before running.',
    };
  }

  return {
    matched: false,
    fields: {},
    summary: 'No pattern matched. Please adjust the input fields manually.',
  };
}
