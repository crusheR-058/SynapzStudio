// Prints the version the next release gets: the one in package.json if that is new, else
// one more than the last release.
//
//   node scripts/next-version.mjs v1.7.0 1.7.0    ->  1.7.1
//
// Android counts a version as one number, with two digits for each of the last two parts
// (mobile/app.config.js), and so does this: 1.7.99 is followed by 1.8.0.

const [last, wanted] = process.argv.slice(2).map((version) => {
  const number = version.replace('v', '').split('.').reduce((n, part) => n * 100 + Number(part), 0)
  if (!number) throw new Error(`not a version: ${version}`)
  return number
})
const next = Math.max(last + 1, wanted)
console.log([next / 10000, (next / 100) % 100, next % 100].map(Math.floor).join('.'))
