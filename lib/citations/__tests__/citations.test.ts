/**
 * Node test script for the citation engine. No test runner needed:
 *
 *   npx sucrase lib/citations -d /tmp/cit --transforms typescript,imports
 *   NODE_PATH=$PWD/node_modules node /tmp/cit/__tests__/citations.test.js
 *
 * Exits non-zero on the first failing group and prints a summary.
 */
import assert from "node:assert/strict"

import { bibliographyDocument } from "../docx"
import { bibliographyText, formatBibliography, formatInText, formatReference, missingFields } from "../format"
import { detectQuery, isbn10to13, normalizeDoi } from "../identifiers"
import { initials, parseName } from "../names"
import { fromCrossref } from "../parse-crossref"
import { cleanPageTitle, parseHtmlMetadata } from "../parse-html"
import { fromOpenLibraryData, fromOpenLibraryEdition, openLibraryAuthorKeys } from "../parse-openlibrary"
import { assertFetchableUrl, isBlockedIp } from "../safe-fetch"
import { LookupResultSchema, StoreSchema, sanitizeFields } from "../schema"
import { editionLabel, parseLooseDate, runsToHtml, runsToText, sentenceCase, shortTitle, titleCase } from "../text"
import type { Citation, CitationFields, Contributor, Run, SourceType, StyleId } from "../types"

let passed = 0
let failed = 0
const queue: [string, () => void | Promise<void>][] = []
function test(name: string, fn: () => void | Promise<void>) {
  queue.push([name, fn])
}

const P = (given: string, family: string): Contributor => ({ kind: "person", given, family })
const O = (name: string): Contributor => ({ kind: "org", name })
let seq = 0
const C = (type: SourceType, fields: Partial<CitationFields>): Citation => ({
  id: `c${++seq}`,
  type,
  fields: { authors: [], ...fields },
  createdAt: seq,
})
/** Runs as text with *italics* marked, for readable assertions. */
const md = (runs: Run[]) => runs.map((r) => (r.italic ? `*${r.text}*` : r.text)).join("")
const ref = (c: Citation, style: StyleId) => md(formatReference(c, style))
const cite = (c: Citation, style: StyleId, opts = {}) => md(formatInText(c, style, opts).parenthetical)
const narr = (c: Citation, style: StyleId) => md(formatInText(c, style).narrative ?? [])

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const journal = C("journal", {
  authors: [P("Kaiming", "He"), P("Xiangyu", "Zhang"), P("Shaoqing", "Ren"), P("Jian", "Sun")],
  title: "Deep Residual Learning for Image Recognition",
  container: "journal of machine learning research",
  year: "2016",
  volume: "17",
  issue: "3",
  pages: "770-778",
  doi: "https://doi.org/10.1109/CVPR.2016.90",
})
const twoAuthorJournal = C("journal", {
  authors: [P("Jane A.", "Smith"), P("Kwame", "Lee")],
  title: "Sleep and memory in adolescents",
  container: "Journal of Sleep Research",
  year: "2020",
  volume: "29",
  issue: "4",
  pages: "e13012",
  doi: "10.1111/jsr.13012",
})
const book = C("book", {
  authors: [P("Daniel", "Kahneman")],
  title: "Thinking, Fast and Slow",
  publisher: "Farrar, Straus and Giroux",
  place: "New York",
  year: "2011",
})
const book2ed = C("book", {
  authors: [P("Robert M.", "Sapolsky")],
  title: "why zebras don't get ulcers",
  edition: "3rd",
  publisher: "Holt Paperbacks",
  place: "New York",
  year: "2004",
})
const website = C("website", {
  authors: [P("Mary", "Johnson")],
  title: "How Sleep Affects Your Grades",
  container: "Sleep Foundation",
  year: "2023",
  month: "3",
  day: "14",
  url: "https://www.sleepfoundation.org/grades",
  accessed: "2026-12-01",
})
const websiteNoAuthorNoDate = C("website", {
  title: "Citation Basics",
  container: "Purdue OWL",
  url: "https://owl.purdue.edu/citation",
  accessed: "2026-12-01",
})
const orgWebsite = C("website", {
  authors: [O("World Health Organization")],
  title: "Climate change and health",
  container: "World Health Organization",
  year: "2023",
  month: "10",
  day: "12",
  url: "https://www.who.int/climate",
  accessed: "2026-12-01",
})
const news = C("newspaper", {
  authors: [P("Kate", "Lee")],
  title: "Why Are Bees Disappearing?",
  container: "the new york times",
  year: "2021",
  month: "5",
  day: "4",
  url: "https://www.nytimes.com/bees",
})
const video = C("video", {
  authors: [O("TED-Ed")],
  title: "What Would Happen if You Didn't Sleep?",
  container: "YouTube",
  year: "2015",
  month: "11",
  day: "12",
  url: "https://www.youtube.com/watch?v=dqONk48l5vY",
  accessed: "2026-12-01",
})
const report = C("report", {
  authors: [O("National Cancer Institute")],
  title: "Annual Report to the Nation on the Status of Cancer",
  number: "NIH-20-123",
  publisher: "National Cancer Institute",
  place: "Bethesda, MD",
  year: "2020",
  url: "https://www.cancer.gov/report",
})
const thesis = C("thesis", {
  authors: [P("Maria Elena", "García")],
  title: "Essays on Labor Markets",
  degree: "phd",
  publisher: "University of Chicago",
  container: "ProQuest Dissertations and Theses Global",
  year: "2019",
  url: "https://www.proquest.com/docview/123",
})
const thesisUnpublished = C("thesis", {
  authors: [P("Tom", "Reed")],
  title: "Urban heat islands in Leeds",
  degree: "masters",
  publisher: "University of Leeds",
  year: "2018",
})
const manyAuthors = C("journal", {
  authors: Array.from({ length: 23 }, (_, i) => P(`Ann${String.fromCharCode(65 + i)}`, `Author${i + 1}`)),
  title: "A big collaboration",
  container: "Science",
  year: "2022",
  volume: "375",
  pages: "1-10",
})

// ---------------------------------------------------------------------------
// Identifiers
// ---------------------------------------------------------------------------

test("detects DOIs in several forms", () => {
  assert.deepEqual(detectQuery("10.1038/nature12373"), { kind: "doi", value: "10.1038/nature12373" })
  assert.deepEqual(detectQuery("https://doi.org/10.1038/nature12373"), { kind: "doi", value: "10.1038/nature12373" })
  assert.deepEqual(detectQuery("doi: 10.1000/xyz123."), { kind: "doi", value: "10.1000/xyz123" })
  assert.deepEqual(detectQuery("https://dx.doi.org/10.1002%2F%28SICI%291097"), { kind: "doi", value: "10.1002/(SICI)1097" })
  assert.equal(normalizeDoi("not a doi"), "")
})

test("validates ISBN-10 and ISBN-13 check digits", () => {
  assert.deepEqual(detectQuery("0-306-40615-2"), { kind: "isbn", value: "0306406152" })
  assert.deepEqual(detectQuery("ISBN 978-0-306-40615-7"), { kind: "isbn", value: "9780306406157" })
  assert.deepEqual(detectQuery("080442957X"), { kind: "isbn", value: "080442957X" })
  assert.equal(detectQuery("0306406153").kind, "invalid")
  assert.equal(detectQuery("9780306406158").kind, "invalid")
  assert.equal(isbn10to13("0306406152"), "9780306406157")
})

test("detects URLs and rejects other input", () => {
  assert.deepEqual(detectQuery("example.com/page?a=1#frag"), { kind: "url", value: "https://example.com/page?a=1" })
  assert.deepEqual(detectQuery("http://news.bbc.co.uk/x"), { kind: "url", value: "http://news.bbc.co.uk/x" })
  assert.equal(detectQuery("ftp://example.com/file").kind, "invalid")
  assert.equal(detectQuery("just some words").kind, "invalid")
  assert.equal(detectQuery("").kind, "invalid")
})

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

test("initials and name parsing", () => {
  assert.equal(initials("John Ronald Reuel"), "J. R. R.")
  assert.equal(initials("Jean-Paul"), "J.-P.")
  assert.equal(initials("J.R."), "J. R.")
  assert.equal(initials("Mary Ann", false), "M.A.")
  assert.deepEqual(parseName("Smith, John A."), { kind: "person", family: "Smith", given: "John A." })
  assert.deepEqual(parseName("Ludwig van Beethoven"), { kind: "person", given: "Ludwig", family: "van Beethoven" })
  assert.deepEqual(parseName("By Dr. Jane Doe"), { kind: "person", given: "Jane", family: "Doe" })
  assert.deepEqual(parseName("World Health Organization"), { kind: "org", name: "World Health Organization" })
  assert.equal(parseName("https://facebook.com/someone"), null)
})

test("sentence case converts Title Case but keeps typed sentence case, acronyms and proper nouns", () => {
  assert.equal(sentenceCase("Deep Residual Learning for Image Recognition"), "Deep residual learning for image recognition")
  assert.equal(sentenceCase("A history of Canada"), "A history of Canada")
  assert.equal(sentenceCase("The Effects of COVID-19 on NASA Missions: A Systematic Review"), "The effects of COVID-19 on NASA missions: A systematic review")
  assert.equal(sentenceCase("THE GREAT GATSBY REVISITED"), "The great gatsby revisited")
  assert.equal(sentenceCase("Using iPhone Cameras in Field Research"), "Using iPhone cameras in field research")
})

test("title case per style", () => {
  assert.equal(titleCase("the lord of the rings: the return of the king"), "The Lord of the Rings: The Return of the King")
  assert.equal(titleCase("a study with words about things", "apa"), "A Study With Words About Things")
  assert.equal(titleCase("a study with words about things", "mla"), "A Study with Words about Things")
  assert.equal(titleCase("self-report measures in eLife"), "Self-Report Measures in eLife")
  assert.equal(titleCase("what is it for"), "What Is It For")
  assert.equal(titleCase("what happens if we fail", "mla"), "What Happens If We Fail")
  assert.equal(titleCase("what happens if we fail", "apa"), "What Happens if We Fail")
})

test("short titles, editions and dates", () => {
  assert.equal(shortTitle("Deep Residual Learning for Image Recognition"), "Deep Residual Learning")
  assert.equal(shortTitle("How to Cite a Website"), "How to Cite a Website")
  assert.equal(shortTitle("Grit: The Power of Passion"), "Grit")
  assert.equal(editionLabel("2"), "2nd ed.")
  assert.equal(editionLabel("third"), "3rd ed.")
  assert.equal(editionLabel("1"), "")
  assert.equal(editionLabel("Rev."), "Rev. ed.")
  assert.equal(editionLabel("2", "edn"), "2nd edn")
  assert.deepEqual(parseLooseDate("2020-05-04T10:00:00Z"), { year: "2020", month: "5", day: "4" })
  assert.deepEqual(parseLooseDate("May 4, 2020"), { year: "2020", month: "5", day: "4" })
  assert.deepEqual(parseLooseDate("4 Sept. 2020"), { year: "2020", month: "9", day: "4" })
  assert.deepEqual(parseLooseDate("2020/05"), { year: "2020", month: "5" })
  assert.deepEqual(parseLooseDate("c. 1998"), { year: "1998" })
})

// ---------------------------------------------------------------------------
// APA 7
// ---------------------------------------------------------------------------

test("APA 7 references", () => {
  assert.equal(
    ref(journal, "apa"),
    "He, K., Zhang, X., Ren, S., & Sun, J. (2016). Deep residual learning for image recognition. *Journal of Machine Learning Research*, *17*(3), 770–778. https://doi.org/10.1109/CVPR.2016.90",
  )
  assert.equal(
    ref(twoAuthorJournal, "apa"),
    "Smith, J. A., & Lee, K. (2020). Sleep and memory in adolescents. *Journal of Sleep Research*, *29*(4), e13012. https://doi.org/10.1111/jsr.13012",
  )
  assert.equal(ref(book, "apa"), "Kahneman, D. (2011). *Thinking, fast and slow*. Farrar, Straus and Giroux.")
  assert.equal(ref(book2ed, "apa"), "Sapolsky, R. M. (2004). *Why zebras don't get ulcers* (3rd ed.). Holt Paperbacks.")
  assert.equal(ref(website, "apa"), "Johnson, M. (2023, March 14). *How sleep affects your grades*. Sleep Foundation. https://www.sleepfoundation.org/grades")
  assert.equal(
    ref(websiteNoAuthorNoDate, "apa"),
    // Two-word titles are left as typed (too little evidence to recase safely).
    "*Citation Basics*. (n.d.). Purdue OWL. Retrieved December 1, 2026, from https://owl.purdue.edu/citation",
  )
  assert.equal(ref(orgWebsite, "apa"), "World Health Organization. (2023, October 12). *Climate change and health*. https://www.who.int/climate")
  assert.equal(ref(news, "apa"), "Lee, K. (2021, May 4). Why are bees disappearing? *The New York Times*. https://www.nytimes.com/bees")
  assert.equal(
    ref(video, "apa"),
    "TED-Ed. (2015, November 12). *What would happen if you didn't sleep?* [Video]. YouTube. https://www.youtube.com/watch?v=dqONk48l5vY",
  )
  assert.equal(
    ref(report, "apa"),
    "National Cancer Institute. (2020). *Annual report to the nation on the status of cancer* (Report No. NIH-20-123). https://www.cancer.gov/report",
  )
  assert.equal(
    ref(thesis, "apa"),
    "García, M. E. (2019). *Essays on labor markets* [Doctoral dissertation, University of Chicago]. ProQuest Dissertations and Theses Global. https://www.proquest.com/docview/123",
  )
  assert.equal(ref(thesisUnpublished, "apa"), "Reed, T. (2018). *Urban heat islands in Leeds* [Unpublished master’s thesis]. University of Leeds.")
})

test("APA 7 lists 20 authors, then 19 + ellipsis + last", () => {
  const out = ref(manyAuthors, "apa")
  assert.ok(out.startsWith("Author1, A., Author2, A., "), out)
  assert.ok(out.includes("Author19, A., . . . Author23, A. (2022)."), out)
  assert.ok(!out.includes("Author20"), out)
  const twenty = C("journal", { authors: manyAuthors.fields.authors.slice(0, 20), title: "X", year: "2022" })
  assert.ok(ref(twenty, "apa").includes("Author19, A., & Author20, A. (2022)."))
})

test("APA 7 in-text", () => {
  assert.equal(cite(book, "apa"), "(Kahneman, 2011)")
  assert.equal(cite(twoAuthorJournal, "apa"), "(Smith & Lee, 2020)")
  assert.equal(narr(twoAuthorJournal, "apa"), "Smith and Lee (2020)")
  assert.equal(cite(journal, "apa"), "(He et al., 2016)")
  assert.equal(cite(book, "apa", { page: "45-47" }), "(Kahneman, 2011, pp. 45–47)")
  assert.equal(cite(websiteNoAuthorNoDate, "apa"), "(*Citation Basics*, n.d.)")
  const noAuthorArticle = C("newspaper", { title: "Storm hits coast", container: "The Guardian", year: "2020" })
  assert.equal(cite(noAuthorArticle, "apa"), "(“Storm Hits Coast,” 2020)")
})

// ---------------------------------------------------------------------------
// MLA 9
// ---------------------------------------------------------------------------

test("MLA 9 works-cited entries", () => {
  assert.equal(
    ref(journal, "mla"),
    "He, Kaiming, et al. “Deep Residual Learning for Image Recognition.” *Journal of Machine Learning Research*, vol. 17, no. 3, 2016, pp. 770-778, https://doi.org/10.1109/CVPR.2016.90.",
  )
  assert.equal(
    ref(twoAuthorJournal, "mla"),
    "Smith, Jane A., and Kwame Lee. “Sleep and Memory in Adolescents.” *Journal of Sleep Research*, vol. 29, no. 4, 2020, p. e13012, https://doi.org/10.1111/jsr.13012.",
  )
  assert.equal(ref(book, "mla"), "Kahneman, Daniel. *Thinking, Fast and Slow*. Farrar, Straus and Giroux, 2011.")
  assert.equal(ref(book2ed, "mla"), "Sapolsky, Robert M. *Why Zebras Don't Get Ulcers*. 3rd ed., Holt Paperbacks, 2004.")
  assert.equal(
    ref(website, "mla"),
    "Johnson, Mary. “How Sleep Affects Your Grades.” *Sleep Foundation*, 14 Mar. 2023, www.sleepfoundation.org/grades.",
  )
  assert.equal(
    ref(websiteNoAuthorNoDate, "mla"),
    "“Citation Basics.” *Purdue OWL*, owl.purdue.edu/citation. Accessed 1 Dec. 2026.",
  )
  assert.equal(ref(orgWebsite, "mla"), "“Climate Change and Health.” *World Health Organization*, 12 Oct. 2023, www.who.int/climate.")
  assert.equal(ref(news, "mla"), "Lee, Kate. “Why Are Bees Disappearing?” *The New York Times*, 4 May 2021, www.nytimes.com/bees.")
  assert.equal(
    ref(video, "mla"),
    "TED-Ed. “What Would Happen If You Didn't Sleep?” *YouTube*, 12 Nov. 2015, www.youtube.com/watch?v=dqONk48l5vY.",
  )
  assert.equal(
    ref(thesis, "mla"),
    "García, Maria Elena. *Essays on Labor Markets*. 2019. University of Chicago, PhD dissertation. *ProQuest Dissertations and Theses Global*, www.proquest.com/docview/123.",
  )
})

test("MLA 9 in-text", () => {
  assert.equal(cite(twoAuthorJournal, "mla", { page: "12" }), "(Smith and Lee 12)")
  assert.equal(cite(journal, "mla"), "(He et al.)")
  assert.equal(cite(book, "mla", { page: "45-47" }), "(Kahneman 45-47)")
  assert.equal(cite(orgWebsite, "mla"), "(“Climate Change and Health”)")
})

// ---------------------------------------------------------------------------
// Chicago 17
// ---------------------------------------------------------------------------

test("Chicago notes-bibliography entries", () => {
  assert.equal(
    ref(journal, "chicago-nb"),
    "He, Kaiming, Xiangyu Zhang, Shaoqing Ren, and Jian Sun. “Deep Residual Learning for Image Recognition.” *Journal of Machine Learning Research* 17, no. 3 (2016): 770–778. https://doi.org/10.1109/CVPR.2016.90.",
  )
  assert.equal(ref(book, "chicago-nb"), "Kahneman, Daniel. *Thinking, Fast and Slow*. New York: Farrar, Straus and Giroux, 2011.")
  assert.equal(ref(book2ed, "chicago-nb"), "Sapolsky, Robert M. *Why Zebras Don't Get Ulcers*. 3rd ed. New York: Holt Paperbacks, 2004.")
  assert.equal(
    ref(website, "chicago-nb"),
    "Johnson, Mary. “How Sleep Affects Your Grades.” Sleep Foundation. March 14, 2023. https://www.sleepfoundation.org/grades.",
  )
  assert.equal(
    ref(websiteNoAuthorNoDate, "chicago-nb"),
    "“Citation Basics.” Purdue OWL. Accessed December 1, 2026. https://owl.purdue.edu/citation.",
  )
  assert.equal(ref(news, "chicago-nb"), "Lee, Kate. “Why Are Bees Disappearing?” *The New York Times*, May 4, 2021. https://www.nytimes.com/bees.")
  assert.equal(ref(thesis, "chicago-nb"), "García, Maria Elena. “Essays on Labor Markets.” PhD diss., University of Chicago, 2019. https://www.proquest.com/docview/123.")
  assert.equal(cite(book, "chicago-nb", { page: "12" }), "Kahneman, *Thinking, Fast and Slow*, 12.")
  assert.equal(cite(news, "chicago-nb"), "Lee, “Why Are Bees Disappearing?”")
})

test("Chicago author-date entries and in-text", () => {
  assert.equal(
    ref(journal, "chicago-ad"),
    "He, Kaiming, Xiangyu Zhang, Shaoqing Ren, and Jian Sun. 2016. “Deep Residual Learning for Image Recognition.” *Journal of Machine Learning Research* 17 (3): 770–778. https://doi.org/10.1109/CVPR.2016.90.",
  )
  assert.equal(ref(book, "chicago-ad"), "Kahneman, Daniel. 2011. *Thinking, Fast and Slow*. New York: Farrar, Straus and Giroux.")
  assert.equal(
    ref(websiteNoAuthorNoDate, "chicago-ad"),
    "“Citation Basics.” n.d. Purdue OWL. Accessed December 1, 2026. https://owl.purdue.edu/citation.",
  )
  assert.equal(cite(book, "chicago-ad", { page: "12" }), "(Kahneman 2011, 12)")
  assert.equal(cite(twoAuthorJournal, "chicago-ad"), "(Smith and Lee 2020)")
  const three = C("book", { authors: [P("A", "One"), P("B", "Two"), P("C", "Three")], title: "T", year: "2001" })
  assert.equal(cite(three, "chicago-ad"), "(One, Two, and Three 2001)")
  assert.equal(cite(journal, "chicago-ad"), "(He et al. 2016)")
})

// ---------------------------------------------------------------------------
// Harvard
// ---------------------------------------------------------------------------

test("Harvard (Cite Them Right) entries", () => {
  assert.equal(
    ref(journal, "harvard"),
    "He, K. et al. (2016) ‘Deep residual learning for image recognition’, *Journal of Machine Learning Research*, 17(3), pp. 770–778. Available at: https://doi.org/10.1109/CVPR.2016.90.",
  )
  assert.equal(ref(book, "harvard"), "Kahneman, D. (2011) *Thinking, fast and slow*. New York: Farrar, Straus and Giroux.")
  assert.equal(ref(book2ed, "harvard"), "Sapolsky, R.M. (2004) *Why zebras don't get ulcers*. 3rd edn. New York: Holt Paperbacks.")
  assert.equal(
    ref(website, "harvard"),
    "Johnson, M. (2023) *How sleep affects your grades*. Available at: https://www.sleepfoundation.org/grades (Accessed: 1 December 2026).",
  )
  assert.equal(
    ref(websiteNoAuthorNoDate, "harvard"),
    "*Citation Basics* (no date). Available at: https://owl.purdue.edu/citation (Accessed: 1 December 2026).",
  )
  const three = C("journal", { authors: [P("Ann", "One"), P("Ben", "Two"), P("Cal", "Three")], title: "Three of us", container: "Nature", year: "2019", volume: "1", pages: "5" })
  assert.equal(ref(three, "harvard"), "One, A., Two, B. and Three, C. (2019) ‘Three of us’, *Nature*, 1, p. 5.")
  assert.equal(ref(thesisUnpublished, "harvard"), "Reed, T. (2018) *Urban heat islands in Leeds*. Master’s thesis. University of Leeds.")
  assert.equal(cite(three, "harvard"), "(One, Two and Three, 2019)")
  assert.equal(cite(journal, "harvard", { page: "771" }), "(He et al., 2016, p. 771)")
  assert.equal(cite(websiteNoAuthorNoDate, "harvard"), "(*Citation Basics*, no date)")
})

// ---------------------------------------------------------------------------
// IEEE
// ---------------------------------------------------------------------------

test("IEEE entries", () => {
  assert.equal(
    ref(journal, "ieee"),
    "K. He, X. Zhang, S. Ren, and J. Sun, “Deep residual learning for image recognition,” *Journal of Machine Learning Research*, vol. 17, no. 3, pp. 770–778, 2016, doi: 10.1109/CVPR.2016.90.",
  )
  assert.equal(ref(book2ed, "ieee"), "R. M. Sapolsky, *Why Zebras Don't Get Ulcers*, 3rd ed. New York: Holt Paperbacks, 2004.")
  assert.equal(
    ref(website, "ieee"),
    "M. Johnson. “How sleep affects your grades.” Sleep Foundation. https://www.sleepfoundation.org/grades (accessed Dec. 1, 2026).",
  )
  assert.equal(
    ref(thesis, "ieee"),
    "M. E. García, “Essays on labor markets,” Ph.D. dissertation, University of Chicago, 2019. [Online]. Available: https://www.proquest.com/docview/123",
  )
  const seven = C("journal", { authors: manyAuthors.fields.authors.slice(0, 7), title: "Seven", container: "Science", year: "2022" })
  assert.ok(ref(seven, "ieee").startsWith("A. Author1 et al., "), ref(seven, "ieee"))
  const six = C("journal", { authors: manyAuthors.fields.authors.slice(0, 6), title: "Six", container: "Science", year: "2022" })
  assert.ok(ref(six, "ieee").startsWith("A. Author1, A. Author2, A. Author3, A. Author4, A. Author5, and A. Author6, "), ref(six, "ieee"))
})

// ---------------------------------------------------------------------------
// Bibliography-level rules
// ---------------------------------------------------------------------------

test("sorting, 2020a/2020b, repeated authors and IEEE numbering", () => {
  const lee2021b = C("journal", { authors: [P("Kate", "Lee")], title: "Another bee study", container: "Nature", year: "2021" })
  const list = [video, news, book, lee2021b, journal]
  const apaList = formatBibliography(list, "apa")
  assert.deepEqual(
    apaList.map((e) => e.id),
    [journal.id, book.id, lee2021b.id, news.id, video.id],
  )
  assert.equal(apaList[2].suffix, "a")
  assert.equal(apaList[3].suffix, "b")
  assert.ok(apaList[3].text.startsWith("Lee, K. (2021b, May 4)."), apaList[3].text)
  assert.equal(md(apaList[3].inText.parenthetical), "(Lee, 2021b)")

  const mlaList = formatBibliography(list, "mla")
  const lees = mlaList.filter((e) => e.citation.fields.authors[0]?.family === "Lee")
  assert.ok(lees[0].text.startsWith("Lee, Kate."), lees[0].text)
  assert.ok(lees[1].text.startsWith("---. "), lees[1].text)

  const ieeeList = formatBibliography(list, "ieee")
  assert.deepEqual(
    ieeeList.map((e) => e.number),
    [1, 2, 3, 4, 5],
  )
  assert.equal(ieeeList[0].id, video.id)
  assert.equal(md(ieeeList[2].inText.parenthetical), "[3]")
  assert.ok(bibliographyText(ieeeList, "ieee").startsWith("References\n\n[1] TED-Ed."))
  assert.ok(bibliographyText(mlaList, "mla").startsWith("Works Cited\n\n"))
})

test("HTML output keeps italics and escapes markup", () => {
  const evil = C("book", { authors: [P("A", "B")], title: "Salt & pepper <img src=x onerror=alert(1)>", year: "2020" })
  const runs = formatReference(evil, "apa")
  const html = runsToHtml(runs)
  assert.ok(html.includes("<i>Salt &amp; pepper &lt;img src=x onerror=alert(1)&gt;</i>"), html)
  assert.ok(!html.includes("<img"), html)
  assert.ok(runsToText(runs).includes("<img src=x"))
})

test("missing-field hints", () => {
  assert.deepEqual(missingFields(C("journal", { title: "x" })), ["author", "journal", "year", "volume", "pages"])
  assert.deepEqual(missingFields(website), [])
})

// ---------------------------------------------------------------------------
// Parsers (hand-built sample payloads)
// ---------------------------------------------------------------------------

test("Crossref journal article", () => {
  const sample = {
    status: "ok",
    message: {
      type: "journal-article",
      title: ["Attention Is <i>All</i> You Need"],
      author: [
        { given: "Ashish", family: "Vaswani", sequence: "first" },
        { given: "Noam", family: "Shazeer" },
        { name: "Google Brain Team" },
      ],
      "container-title": ["Advances in Neural Information Processing Systems"],
      publisher: "Curran Associates",
      volume: "30",
      issue: "1",
      page: "5998-6008",
      DOI: "10.5555/3295222.3295349",
      issued: { "date-parts": [[2017, 12]] },
      "published-print": { "date-parts": [[2017, 12, 4]] },
    },
  }
  const r = fromCrossref(sample)!
  assert.equal(r.type, "journal")
  assert.equal(r.fields.title, "Attention Is All You Need")
  assert.deepEqual(r.fields.authors[0], { kind: "person", given: "Ashish", family: "Vaswani" })
  assert.equal(r.fields.authors[2].kind, "org")
  assert.equal(r.fields.container, "Advances in Neural Information Processing Systems")
  assert.equal(r.fields.year, "2017")
  assert.equal(r.fields.month, "12")
  assert.equal(r.fields.pages, "5998-6008")
  assert.equal(r.fields.doi, "10.5555/3295222.3295349")
  const v = LookupResultSchema.parse({ type: r.type, fields: sanitizeFields(r.fields as unknown as Record<string, unknown>) })
  assert.equal(v.fields.volume, "30")
})

test("Crossref book chapter becomes the book, dissertation becomes thesis", () => {
  const chapter = fromCrossref({
    message: {
      type: "book-chapter",
      title: ["Neural Networks"],
      "container-title": ["Pattern Recognition and Machine Learning"],
      author: [{ given: "Christopher M.", family: "Bishop" }],
      publisher: "Springer",
      "publisher-location": "New York",
      issued: { "date-parts": [[2006]] },
      DOI: "10.1007/978-0-387-45528-0_5",
    },
  })!
  assert.equal(chapter.type, "book")
  assert.equal(chapter.fields.title, "Pattern Recognition and Machine Learning")
  assert.equal(chapter.fields.place, "New York")
  assert.ok(chapter.note?.includes("chapter"))
  const diss = fromCrossref({
    message: {
      type: "dissertation",
      title: ["On Things"],
      author: [{ given: "A", family: "B" }],
      institution: [{ name: "MIT" }],
      degree: ["Master of Science"],
      issued: { "date-parts": [[2015]] },
    },
  })!
  assert.equal(diss.type, "thesis")
  assert.equal(diss.fields.publisher, "MIT")
  assert.equal(diss.fields.degree, "masters")
  assert.equal(fromCrossref({ message: {} }), null)
})

test("Open Library Books API and edition records", () => {
  const data = {
    "ISBN:9780140328721": {
      title: "Fantastic Mr. Fox",
      authors: [{ url: "https://openlibrary.org/authors/OL34184A", name: "Roald Dahl" }],
      publishers: [{ name: "Puffin" }],
      publish_places: [{ name: "New York" }],
      publish_date: "October 1, 1988",
      number_of_pages: 96,
    },
  }
  const r = fromOpenLibraryData(data, "9780140328721")!
  assert.equal(r.type, "book")
  assert.equal(r.fields.title, "Fantastic Mr. Fox")
  assert.deepEqual(r.fields.authors, [{ kind: "person", given: "Roald", family: "Dahl" }])
  assert.equal(r.fields.publisher, "Puffin")
  assert.equal(r.fields.year, "1988")
  assert.equal(fromOpenLibraryData({}, "123"), null)

  const edition = {
    title: "The Pragmatic Programmer",
    subtitle: "your journey to mastery",
    authors: [{ key: "/authors/OL1A" }, { key: "/authors/OL2A" }],
    publishers: ["Addison-Wesley"],
    publish_date: "2019",
    edition_name: "20th anniversary ed.",
  }
  assert.deepEqual(openLibraryAuthorKeys(edition), ["/authors/OL1A", "/authors/OL2A"])
  const e = fromOpenLibraryEdition(edition, ["David Thomas", "Andrew Hunt"])!
  assert.equal(e.fields.title, "The Pragmatic Programmer: your journey to mastery")
  assert.equal(e.fields.authors.length, 2)
  assert.equal(e.fields.edition, "20")
})

const NEWS_HTML = `<!doctype html><html><head>
<meta charset="utf-8">
<title>Bees are disappearing &mdash; here&#39;s why | The Daily Planet</title>
<meta property="og:title" content="Bees are disappearing &mdash; here&#39;s why">
<meta property="og:site_name" content="The Daily Planet">
<meta property="og:type" content="article">
<meta name="author" content="https://facebook.com/dailyplanet">
<link rel="canonical" href="/news/bees?utm_source=x">
<script type="application/ld+json">
{"@context":"https://schema.org","@graph":[
 {"@type":"WebPage","name":"Bees page"},
 {"@type":"NewsArticle","headline":"Bees Are Disappearing - Here's Why",
  "datePublished":"2021-05-04T08:30:00-04:00",
  "author":[{"@type":"Person","name":"Lois Lane"},{"@type":"Person","givenName":"Clark","familyName":"Kent"}],
  "publisher":{"@type":"Organization","name":"Daily Planet Media"},
  "isPartOf":{"@type":"CreativeWork","name":"The Daily Planet"}}
]}
</script>
</head><body><p>Text</p></body></html>`

test("HTML: news article via JSON-LD, canonical URL cleaned", () => {
  const r = parseHtmlMetadata(NEWS_HTML, "https://www.dailyplanet.com/news/bees?utm_source=x&id=5")
  assert.equal(r.type, "newspaper")
  assert.equal(r.fields.title, "Bees Are Disappearing - Here's Why")
  assert.deepEqual(r.fields.authors, [
    { kind: "person", given: "Lois", family: "Lane" },
    { kind: "person", given: "Clark", family: "Kent" },
  ])
  assert.equal(r.fields.container, "The Daily Planet")
  assert.equal(r.fields.year, "2021")
  assert.equal(r.fields.month, "5")
  assert.equal(r.fields.day, "4")
  assert.equal(r.fields.url, "https://www.dailyplanet.com/news/bees")
})

const JOURNAL_HTML = `<html><head>
<meta name="citation_title" content="Sleep and Memory in Adolescents">
<meta name="citation_author" content="Smith, Jane A.">
<meta name="citation_author" content="Lee, Kwame">
<meta name="citation_journal_title" content="Journal of Sleep Research">
<meta name="citation_publisher" content="Wiley">
<meta name="citation_publication_date" content="2020/08/01">
<meta name="citation_volume" content="29">
<meta name="citation_issue" content="4">
<meta name="citation_firstpage" content="101">
<meta name="citation_lastpage" content="117">
<meta name="citation_doi" content="doi:10.1111/jsr.13012">
<meta property="og:site_name" content="Wiley Online Library">
</head></html>`

test("HTML: journal page via citation_* tags", () => {
  const r = parseHtmlMetadata(JOURNAL_HTML, "https://onlinelibrary.wiley.com/doi/10.1111/jsr.13012")
  assert.equal(r.type, "journal")
  assert.equal(r.fields.title, "Sleep and Memory in Adolescents")
  assert.deepEqual(r.fields.authors[0], { kind: "person", family: "Smith", given: "Jane A." })
  assert.equal(r.fields.container, "Journal of Sleep Research")
  assert.equal(r.fields.volume, "29")
  assert.equal(r.fields.issue, "4")
  assert.equal(r.fields.pages, "101–117")
  assert.equal(r.fields.year, "2020")
  assert.equal(r.fields.month, "8")
  assert.equal(r.fields.day, undefined)
  assert.equal(r.doi, "10.1111/jsr.13012")
  assert.equal(r.fields.publisher, "Wiley")
})

const VIDEO_HTML = `<html><head>
<title>What would happen if you didn't sleep? - YouTube</title>
<meta property="og:title" content="What would happen if you didn&#39;t sleep?">
<meta property="og:type" content="video.other">
<meta property="og:site_name" content="YouTube">
<meta itemprop="datePublished" content="2015-11-12T08:00:00-08:00">
</head><body>
<span itemprop="author" itemscope itemtype="http://schema.org/Person"><link itemprop="url" href="http://www.youtube.com/@TEDEd"><link itemprop="name" content="TED-Ed"></span>
</body></html>`

test("HTML: YouTube-style video page", () => {
  const r = parseHtmlMetadata(VIDEO_HTML, "https://www.youtube.com/watch?v=dqONk48l5vY&si=abc")
  assert.equal(r.type, "video")
  assert.equal(r.fields.title, "What would happen if you didn't sleep?")
  assert.deepEqual(r.fields.authors, [{ kind: "org", name: "TED-Ed" }])
  assert.equal(r.fields.container, "YouTube")
  assert.equal(r.fields.year, "2015")
  assert.equal(r.fields.day, "12")
  assert.equal(r.fields.url, "https://www.youtube.com/watch?v=dqONk48l5vY")
})

test("HTML: plain page with only <title>; title suffix removal", () => {
  const html = `<html><head><title>Getting Started &#x2013; Example Docs</title><meta name="date" content="2024-02-29"></head><body></body></html>`
  const r = parseHtmlMetadata(html, "https://docs.example.com/start")
  assert.equal(r.type, "website")
  assert.equal(r.fields.title, "Getting Started")
  assert.equal(r.fields.year, "2024")
  assert.equal(r.fields.day, "29")
  assert.deepEqual(r.fields.authors, [])
  assert.equal(cleanPageTitle("Climate change | World Health Organization", "World Health Organization", "www.who.int"), "Climate change")
  assert.equal(cleanPageTitle("Part one - Part two", "Unrelated", "example.com"), "Part one - Part two")
})

test("HTML: malformed JSON-LD is ignored", () => {
  const html = `<head><script type="application/ld+json">{not json</script><meta property="og:title" content="Fallback"></head>`
  const r = parseHtmlMetadata(html, "https://example.org/")
  assert.equal(r.fields.title, "Fallback")
})

// ---------------------------------------------------------------------------
// SSRF guards
// ---------------------------------------------------------------------------

test("blocks private, loopback, link-local and metadata addresses", () => {
  for (const ip of [
    "127.0.0.1",
    "10.1.2.3",
    "172.16.5.4",
    "192.168.1.1",
    "169.254.169.254",
    "100.100.100.200",
    "0.0.0.0",
    "255.255.255.255",
    "::",
    "::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "::ffff:a9fe:a9fe",
    "::127.0.0.1",
    "fc00::1",
    "fd00:ec2::254",
    "fe80::1",
    "fe80::1%eth0",
    "ff02::1",
    "64:ff9b::7f00:1",
    "2001:db8::1",
    "2001::1",
    "2002:7f00:1::1",
    "2002:c0a8:0101::1",
    "not-an-ip",
  ]) {
    assert.equal(isBlockedIp(ip), true, ip)
  }
  for (const ip of ["8.8.8.8", "1.1.1.1", "93.184.216.34", "2606:4700:4700::1111", "2a00:1450:4009:80b::200e", "2002:0808:0808::1"]) {
    assert.equal(isBlockedIp(ip), false, ip)
  }
})

test("rejects bad schemes, ports, credentials and internal hosts before fetching", () => {
  const bad = [
    "ftp://example.com/",
    "file:///etc/passwd",
    "http://example.com:8080/",
    "https://example.com:22/",
    "http://localhost/",
    "http://foo.localhost/",
    "http://metadata.google.internal/",
    "http://[::1]/",
    "http://127.0.0.1/",
    "http://2130706433/",
    "http://0x7f.0.0.1/",
    "http://169.254.169.254/latest/meta-data/",
    "http://intranet/",
  ]
  for (const u of bad) assert.throws(() => assertFetchableUrl(new URL(u)), Error, u)
  // Links carrying credentials are refused too. Built at runtime so no
  // credential-shaped literal sits in the source.
  const withLogin = new URL("http://example.com/")
  withLogin.username = "someone"
  assert.throws(() => assertFetchableUrl(withLogin), Error, "url with username")
  for (const u of ["https://example.com/", "http://example.com:80/x", "https://example.com:443/"]) {
    assert.doesNotThrow(() => assertFetchableUrl(new URL(u)), u)
  }
})

// ---------------------------------------------------------------------------
// Storage schema and Word export
// ---------------------------------------------------------------------------

test("store schema accepts saved data and rejects junk", () => {
  const ok = StoreSchema.safeParse({ version: 1, activeId: "p1", projects: [{ id: "p1", name: "Essay", style: "mla", items: [book], updatedAt: 1 }] })
  assert.equal(ok.success, true)
  assert.equal(StoreSchema.safeParse({ version: 1, activeId: "p1", projects: [] }).success, false)
  assert.equal(StoreSchema.safeParse({ version: 2 }).success, false)
})

test("builds a .docx with hanging indents", async () => {
  const { Packer } = await import("docx")
  for (const style of ["apa", "ieee"] as const) {
    const doc = bibliographyDocument(formatBibliography([book, journal, website], style), style)
    const buf = await Packer.toBuffer(doc)
    assert.equal(buf.subarray(0, 2).toString(), "PK")
    const { unzipSync, strFromU8 } = await import("fflate")
    const xml = strFromU8(unzipSync(new Uint8Array(buf))["word/document.xml"])
    assert.ok(xml.includes('w:hanging="720"'), "hanging indent")
    assert.ok(xml.includes("<w:i/>") || xml.includes("<w:i "), "italic run")
    assert.ok(xml.includes(style === "apa" ? "References" : "[1]"), "heading or number")
  }
})

// ---------------------------------------------------------------------------

async function main() {
  for (const [name, fn] of queue) {
    try {
      await fn()
      passed++
      console.log(`  ok   ${name}`)
    } catch (err) {
      failed++
      console.log(`  FAIL ${name}`)
      console.log(`       ${err instanceof Error ? err.message.split("\n").join("\n       ") : String(err)}`)
    }
  }
  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exitCode = 1
}

void main()
