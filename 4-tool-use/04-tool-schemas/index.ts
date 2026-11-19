import Anthropic from '@anthropic-ai/sdk';

// Run: npx tsx 4-tool-use/04-tool-schemas/index.ts
// The tool function from 03-tool-functions plus its schema, the description Claude reads to know
// when and how to call it. No API call yet: the schema is sent to Claude in the next lesson.
//
// Call order:
//
//   getCurrentDatetimeSchema           built at load time, checked by the compiler as Anthropic.Tool
//        │
//        ▼
//   JSON.stringify(schema)             print what Claude will receive
//        │
//        ▼
//   getCurrentDatetime(default)        print what the tool returns for the default format

function getCurrentDatetime(dateFormat = '%Y-%m-%d %H:%M:%S'): string {
  if (!dateFormat) throw new Error('date_format cannot be empty');

  const now = new Date();
  return dateFormat
    .replaceAll('%Y', String(now.getFullYear()))
    .replaceAll('%m', String(now.getMonth() + 1).padStart(2, '0'))
    .replaceAll('%d', String(now.getDate()).padStart(2, '0'))
    .replaceAll('%H', String(now.getHours()).padStart(2, '0'))
    .replaceAll('%M', String(now.getMinutes()).padStart(2, '0'))
    .replaceAll('%S', String(now.getSeconds()).padStart(2, '0'));
}

// Named after the function, as in the lesson. `name` is what Claude sees, so it stays in snake_case.
// The description lists only the six codes our function replaces: the course's "Python strftime codes"
// would invite codes like %A that this function would return unchanged.
const getCurrentDatetimeSchema: Anthropic.Tool = {
  name: 'get_current_datetime',
  description:
    'Returns the current local date and time as a string, formatted with the given format. ' +
    'Use it whenever you need the current date or time, for example to answer "what time is it" ' +
    'or before calculating a date relative to now. ' +
    'You do not know the current time yourself, so call this tool instead of guessing.',
  input_schema: {
    type: 'object',
    properties: {
      date_format: {
        type: 'string',
        description:
          'Format of the returned datetime. Supported codes: %Y (4-digit year), %m (month, 01-12), ' +
          '%d (day, 01-31), %H (hour, 00-23), %M (minute, 00-59), %S (second, 00-59). ' +
          'Any other text is returned as is. Must not be empty.',
        default: '%Y-%m-%d %H:%M:%S',
      },
    },
    required: [],
  },
};

console.log(JSON.stringify(getCurrentDatetimeSchema, null, 2));
console.log(`\nget_current_datetime() returns: ${getCurrentDatetime()}`);
