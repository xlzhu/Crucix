// OFAC — US Treasury Office of Foreign Assets Control Sanctions
// No auth required. Monitors the Specially Designated Nationals (SDN) list
// and consolidated sanctions list for changes.

import { safeFetchHead } from '../utils/fetch.mjs';

const EXPORTS_BASE = 'https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports';

// SDN list endpoints
const SDN_XML_URL = `${EXPORTS_BASE}/SDN.XML`;
const SDN_ADVANCED_URL = `${EXPORTS_BASE}/SDN_ADVANCED.XML`;
const CONS_ADVANCED_URL = `${EXPORTS_BASE}/CONS_ADVANCED.XML`;

// The exports are huge (SDN_ADVANCED.XML measured at 122 MB) but all metadata
// lives in the first kilobyte; sample entries only need the first few hundred
// entries. 64 KB is enough for both and keeps the source far inside its timeout.
const HEAD_BYTES = 64 * 1024;
const HEAD_TIMEOUT_MS = 15000;

// Parse basic info from SDN XML (publish date, entry count)
function parseSDNMetadata(xml) {
  // Keep the shape stable on failure so callers never read undefined fields.
  if (!xml || xml.error) {
    return {
      error: xml?.error || 'No data returned',
      publishDate: null,
      entryCount: null,
      recordCount: null,
      hasData: false,
      dataSize: 0,
      sampled: true,
    };
  }

  const raw = xml.rawText || '';

  // Extract publish date
  const publishDate = raw.match(/<Publish_Date>(.*?)<\/Publish_Date>/)?.[1]
    || raw.match(/<publish_date>(.*?)<\/publish_date>/i)?.[1]
    || null;

  // <sdnEntry> occurrences inside the sampled head (not the whole list) —
  // `recordCount` from <Record_Count> is the authoritative total.
  const entryMatches = raw.match(/<sdnEntry>/gi);
  const entryCount = entryMatches ? entryMatches.length : null;

  // Extract record count if present
  const recordCount = raw.match(/<Record_Count>(.*?)<\/Record_Count>/)?.[1]
    || raw.match(/<records_count>(.*?)<\/records_count>/i)?.[1]
    || null;

  return {
    publishDate,
    entryCount,
    recordCount: recordCount ? parseInt(recordCount, 10) : null,
    hasData: raw.length > 0,
    dataSize: raw.length,
    sampled: true,
  };
}

// The ADVANCED export uses schema v3: no <Publish_Date>, but a <DateOfIssue>
// element split into Year/Month/Day. Parsed as MM/DD/YYYY to match the other list.
function parseDateOfIssue(raw) {
  const year = raw.match(/<DateOfIssue[^>]*>\s*<Year>(\d{4})<\/Year>/)?.[1];
  const month = raw.match(/<DateOfIssue[^>]*>[\s\S]*?<Month>(\d{1,2})<\/Month>/)?.[1];
  const day = raw.match(/<DateOfIssue[^>]*>[\s\S]*?<Day>(\d{1,2})<\/Day>/)?.[1];
  if (!year || !month || !day) return null;
  return `${month.padStart(2, '0')}/${day.padStart(2, '0')}/${year}`;
}

// Fetch SDN list metadata from the document head (header + first entries)
export async function getSDNMetadata() {
  const data = await safeFetchHead(SDN_XML_URL, { timeout: HEAD_TIMEOUT_MS, maxBytes: HEAD_BYTES });
  return parseSDNMetadata(data);
}

// Fetch advanced SDN data (includes more structured info) — head only
export async function getSDNAdvanced() {
  const data = await safeFetchHead(SDN_ADVANCED_URL, { timeout: HEAD_TIMEOUT_MS, maxBytes: HEAD_BYTES });
  return parseSDNMetadata(data);
}

// Fetch consolidated list metadata — head only
export async function getConsolidatedMetadata() {
  const data = await safeFetchHead(CONS_ADVANCED_URL, { timeout: HEAD_TIMEOUT_MS, maxBytes: HEAD_BYTES });
  return parseSDNMetadata(data);
}

// Parse recent SDN entries from XML snippet
function parseRecentEntries(xml) {
  if (!xml || xml.error) return [];

  const raw = xml.rawText || '';
  const entries = [];
  const entryRegex = /<sdnEntry>([\s\S]*?)<\/sdnEntry>/gi;
  let match;
  let count = 0;

  while ((match = entryRegex.exec(raw)) !== null && count < 20) {
    const content = match[1];
    const uid = content.match(/<uid>(.*?)<\/uid>/i)?.[1];
    const lastName = content.match(/<lastName>(.*?)<\/lastName>/i)?.[1];
    const firstName = content.match(/<firstName>(.*?)<\/firstName>/i)?.[1];
    const sdnType = content.match(/<sdnType>(.*?)<\/sdnType>/i)?.[1];

    // Extract programs
    const programs = [];
    const progRegex = /<program>(.*?)<\/program>/gi;
    let progMatch;
    while ((progMatch = progRegex.exec(content)) !== null) {
      programs.push(progMatch[1]);
    }

    if (uid || lastName) {
      entries.push({
        uid,
        name: [firstName, lastName].filter(Boolean).join(' '),
        type: sdnType,
        programs,
      });
      count++;
    }
  }

  return entries;
}

// Briefing — report on sanctions list status and metadata
export async function briefing() {
  // Two head reads instead of three full downloads: SDN.XML supplies the header,
  // SDN_ADVANCED.XML supplies both its header and the sample entries. Re-fetching
  // the advanced export a second time (the previous behaviour) doubled a 122 MB
  // transfer for data we already had.
  const [sdnRaw, advancedRaw] = await Promise.all([
    safeFetchHead(SDN_XML_URL, { timeout: HEAD_TIMEOUT_MS, maxBytes: HEAD_BYTES }),
    safeFetchHead(SDN_ADVANCED_URL, { timeout: HEAD_TIMEOUT_MS, maxBytes: HEAD_BYTES }),
  ]);
  const sdnMeta = parseSDNMetadata(sdnRaw);
  const advancedMeta = parseSDNMetadata(advancedRaw);
  // Schema v3 carries no Publish_Date/Record_Count; fall back to DateOfIssue.
  if (!advancedMeta.publishDate) advancedMeta.publishDate = parseDateOfIssue(advancedRaw?.rawText || '');
  // Only SDN.XML uses <sdnEntry>, so the samples come from its head (the ADVANCED
  // head is still inside ReferenceValueSets, which contains no entries).
  const sampleEntries = parseRecentEntries(sdnRaw);

  return {
    source: 'OFAC Sanctions',
    timestamp: new Date().toISOString(),
    lastUpdated: sdnMeta.publishDate || advancedMeta.publishDate || 'unknown',
    sdnList: {
      publishDate: sdnMeta.publishDate,
      entryCount: sdnMeta.entryCount,
      recordCount: sdnMeta.recordCount,
      dataAvailable: sdnMeta.hasData,
    },
    advancedList: {
      publishDate: advancedMeta.publishDate,
      entryCount: advancedMeta.entryCount,
      recordCount: advancedMeta.recordCount,
      dataAvailable: advancedMeta.hasData,
    },
    sampleEntries: sampleEntries.slice(0, 10),
    endpoints: {
      sdnXml: SDN_XML_URL,
      sdnAdvanced: SDN_ADVANCED_URL,
      consolidatedAdvanced: CONS_ADVANCED_URL,
    },
  };
}

// Run standalone
if (process.argv[1]?.endsWith('ofac.mjs')) {
  const data = await briefing();
  console.log(JSON.stringify(data, null, 2));
}
