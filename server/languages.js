// Language learning: catalog, downloadable learning plans and the roadmap.
//
// Spoken-language word lists are downloaded from the open-source
// "FrequencyWords" project (word frequency lists built from OpenSubtitles):
//   https://github.com/hermitdave/FrequencyWords  (MIT / CC-BY-SA-4.0 content)
// Learning the most frequent words first is the fastest route to understanding
// real speech - the top 1000 words cover roughly 80% of everyday conversation.
// Sign languages use a bundled core-vocabulary list with links to video dictionaries.
const fs = require('node:fs');
const path = require('node:path');
const { DATA_DIR } = require('./db');

const PLAN_DIR = path.join(DATA_DIR, 'plans');
const FREQ_URL = (code) => `https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/${code}/${code}_50k.txt`;
const PLAN_SIZE = 5000;

const LANGUAGES = [
  { code: 'es', name: 'Spanish', flag: '🇪🇸', src: 'es' },
  { code: 'fr', name: 'French', flag: '🇫🇷', src: 'fr' },
  { code: 'de', name: 'German', flag: '🇩🇪', src: 'de' },
  { code: 'it', name: 'Italian', flag: '🇮🇹', src: 'it' },
  { code: 'pt', name: 'Portuguese (Brazil)', flag: '🇧🇷', src: 'pt_br' },
  { code: 'pt-pt', name: 'Portuguese (Portugal)', flag: '🇵🇹', src: 'pt' },
  { code: 'nl', name: 'Dutch', flag: '🇳🇱', src: 'nl' },
  { code: 'sv', name: 'Swedish', flag: '🇸🇪', src: 'sv' },
  { code: 'no', name: 'Norwegian', flag: '🇳🇴', src: 'no' },
  { code: 'da', name: 'Danish', flag: '🇩🇰', src: 'da' },
  { code: 'fi', name: 'Finnish', flag: '🇫🇮', src: 'fi' },
  { code: 'pl', name: 'Polish', flag: '🇵🇱', src: 'pl' },
  { code: 'cs', name: 'Czech', flag: '🇨🇿', src: 'cs' },
  { code: 'ru', name: 'Russian', flag: '🇷🇺', src: 'ru' },
  { code: 'uk', name: 'Ukrainian', flag: '🇺🇦', src: 'uk' },
  { code: 'el', name: 'Greek', flag: '🇬🇷', src: 'el' },
  { code: 'tr', name: 'Turkish', flag: '🇹🇷', src: 'tr' },
  { code: 'ar', name: 'Arabic', flag: '🇸🇦', src: 'ar' },
  { code: 'he', name: 'Hebrew', flag: '🇮🇱', src: 'he' },
  { code: 'hi', name: 'Hindi', flag: '🇮🇳', src: 'hi' },
  { code: 'ja', name: 'Japanese', flag: '🇯🇵', src: 'ja' },
  { code: 'ko', name: 'Korean', flag: '🇰🇷', src: 'ko' },
  { code: 'zh', name: 'Chinese (Simplified)', flag: '🇨🇳', src: 'zh_cn' },
  { code: 'vi', name: 'Vietnamese', flag: '🇻🇳', src: 'vi' },
  { code: 'th', name: 'Thai', flag: '🇹🇭', src: 'th' },
  { code: 'id', name: 'Indonesian', flag: '🇮🇩', src: 'id' },
  { code: 'ro', name: 'Romanian', flag: '🇷🇴', src: 'ro' },
  { code: 'hu', name: 'Hungarian', flag: '🇭🇺', src: 'hu' },
  { code: 'en', name: 'English', flag: '🇬🇧', src: 'en' },
  { code: 'asl', name: 'American Sign Language', flag: '🤟', sign: true },
  { code: 'bsl', name: 'British Sign Language', flag: '🤟', sign: true },
];

// Core vocabulary for sign languages (ordered roughly by usefulness for beginners).
const SIGN_CORE = `hello goodbye please thank-you sorry yes no name nice-to-meet-you how-are-you fine good bad
understand don't-understand again slow help want need like love family mother father sister brother baby
friend boyfriend girlfriend husband wife man woman boy girl child people deaf hearing sign learn teacher
student school work home house bathroom water eat drink food hungry thirsty more finished stop wait go come
where what who when why how which time today tomorrow yesterday now later morning afternoon night day week
month year always never sometimes again know think feel happy sad angry tired sick hurt scared excited bored
hot cold big small many few all some same different new old young beautiful funny easy hard right wrong true
one two three four five six seven eight nine ten color red blue green yellow black white orange purple pink
brown dog cat bird car bus bike walk run drive play read write book phone computer money buy store pay
open close start finish give take make have see look watch hear listen talk tell ask answer show remember forget
breakfast lunch dinner coffee tea milk apple bread pizza cake ice-cream party birthday christmas holiday
weather rain snow sun wind hot-weather summer winter spring fall city country world doctor hospital police
church sleep wake-up shower clothes shirt shoes hat bed chair table door window kitchen car-park outside inside
up down here there near far left right next before after because but with without also maybe can can't will
practice sentence question finger-spell alphabet number`.split(/\s+/).filter(Boolean).map(w => w.replace(/-/g, ' '));

// Roadmap: a CEFR-style progression. Each stage pairs a vocabulary range (from the
// frequency plan) with concrete skills to tick off. A stage counts as complete when
// every task is ticked AND at least 80% of its words are learned in flashcards.
function buildRoadmap(lang) {
  const n = lang.name;
  const yt = (s) => `https://www.youtube.com/results?search_query=${encodeURIComponent(s)}`;
  if (lang.sign) {
    const dict = lang.code === 'asl' ? 'https://www.handspeak.com/' : 'https://www.signbsl.com/';
    return [
      { key: 's1', title: 'Foundations', level: 'Starter', words: [1, 40], tasks: [
        { key: 's1-alpha', text: `Learn the ${n} fingerspelling alphabet`, link: yt(`${n} alphabet fingerspelling`) },
        { key: 's1-name', text: 'Fingerspell your own name and your partner\'s name fluently' },
        { key: 's1-num', text: 'Sign numbers 1-10', link: yt(`${n} numbers 1-10`) },
        { key: 's1-greet', text: 'Hold a 1-minute greeting conversation (hello, name, how are you)' },
      ] },
      { key: 's2', title: 'Everyday signs', level: 'Beginner', words: [41, 120], tasks: [
        { key: 's2-q', text: 'Learn WH-question signs and their facial expressions', link: yt(`${n} wh questions facial expressions`) },
        { key: 's2-fam', text: 'Describe your family members in signs' },
        { key: 's2-time', text: 'Sign days of the week and times of day' },
        { key: 's2-deaf', text: 'Learn basic Deaf culture etiquette (getting attention, eye contact)', link: yt(`Deaf culture etiquette ${n}`) },
      ] },
      { key: 's3', title: 'Conversations', level: 'Intermediate', words: [121, SIGN_CORE.length], tasks: [
        { key: 's3-space', text: 'Use signing space and pointing to refer to people/places' },
        { key: 's3-classifier', text: 'Learn 5 common classifier handshapes', link: yt(`${n} classifiers beginner`) },
        { key: 's3-story', text: 'Sign a short story about your day (2 minutes)' },
        { key: 's3-video', text: 'Watch a native signer video without captions and summarize it' },
        { key: 's3-dict', text: 'Look up 20 signs you need personally in a sign dictionary', link: dict },
      ] },
    ];
  }
  return [
    { key: 's1', title: 'Foundations', level: 'A1 · start', words: [1, 100], tasks: [
      { key: 's1-sounds', text: `Learn the ${n} alphabet / writing system and core pronunciation`, link: yt(`${n} pronunciation for beginners`) },
      { key: 's1-greet', text: 'Greetings, introducing yourself, please/thank you' },
      { key: 's1-num', text: 'Numbers 1-20' },
      { key: 's1-be', text: 'The verb "to be" and personal pronouns' },
    ] },
    { key: 's2', title: 'Survival', level: 'A1', words: [101, 500], tasks: [
      { key: 's2-present', text: 'Present tense of regular verbs', link: yt(`${n} present tense beginner`) },
      { key: 's2-questions', text: 'Asking questions (who, what, where, when, why, how)' },
      { key: 's2-time', text: 'Numbers to 100, days, months, telling the time' },
      { key: 's2-ci', text: 'Watch 1 hour total of beginner "comprehensible input" videos', link: yt(`${n} comprehensible input beginner`) },
      { key: 's2-intro', text: 'Record yourself giving a 1-minute self introduction' },
    ] },
    { key: 's3', title: 'Everyday life', level: 'A2', words: [501, 1000], tasks: [
      { key: 's3-past', text: 'Past tense(s)', link: yt(`${n} past tense explained`) },
      { key: 's3-describe', text: 'Describing people, places and things (adjectives, agreement)' },
      { key: 's3-errands', text: 'Role-play shopping, ordering food and asking for directions with your partner' },
      { key: 's3-read', text: 'Read 5 graded readers / short stories for learners' },
      { key: 's3-talk', text: 'Have a 10-minute conversation with a native speaker or tutor' },
    ] },
    { key: 's4', title: 'Conversational', level: 'B1', words: [1001, 2000], tasks: [
      { key: 's4-future', text: 'Future and conditional forms' },
      { key: 's4-opinions', text: 'Giving opinions, agreeing/disagreeing, connecting words' },
      { key: 's4-podcast', text: 'Follow a podcast for learners for 10 episodes', link: yt(`${n} podcast for learners intermediate`) },
      { key: 's4-journal', text: 'Write a short journal entry in the language 10 times' },
      { key: 's4-convo', text: 'Hold a 30-minute conversation on everyday topics' },
    ] },
    { key: 's5', title: 'Independent', level: 'B2', words: [2001, 3500], tasks: [
      { key: 's5-subj', text: 'Advanced grammar: subjunctive / complex clauses (where applicable)' },
      { key: 's5-show', text: 'Watch a full TV series season with target-language subtitles' },
      { key: 's5-news', text: 'Read native news articles weekly for a month' },
      { key: 's5-debate', text: 'Debate a topic with your partner or a tutor in the language' },
    ] },
    { key: 's6', title: 'Advanced', level: 'C1', words: [3501, PLAN_SIZE], tasks: [
      { key: 's6-idioms', text: 'Learn 50 common idioms and expressions' },
      { key: 's6-book', text: 'Read a full native novel' },
      { key: 's6-nosubs', text: 'Watch films without subtitles' },
      { key: 's6-present', text: 'Give a 10-minute presentation in the language' },
    ] },
  ];
}

function getLanguage(code) { return LANGUAGES.find(l => l.code === code); }
function planPath(code) { return path.join(PLAN_DIR, `${code.replace(/[^a-z-]/g, '')}.json`); }

function loadPlan(code) {
  const lang = getLanguage(code);
  if (!lang) return null;
  if (lang.sign) {
    return { code, name: lang.name, sign: true, source: 'Bundled core sign vocabulary', words: SIGN_CORE, downloadedAt: null };
  }
  try { return JSON.parse(fs.readFileSync(planPath(code), 'utf8')); } catch { return null; }
}

function planStatus(code) {
  const lang = getLanguage(code);
  if (!lang) return { downloaded: false };
  if (lang.sign) return { downloaded: true, words: SIGN_CORE.length, bundled: true };
  try {
    const st = fs.statSync(planPath(code));
    const p = loadPlan(code);
    return { downloaded: true, words: p.words.length, downloadedAt: p.downloadedAt, bytes: st.size };
  } catch { return { downloaded: false }; }
}

const inFlight = new Map();
async function downloadPlan(code) {
  const lang = getLanguage(code);
  if (!lang) throw new Error('Unknown language');
  if (lang.sign) return loadPlan(code);
  if (inFlight.has(code)) return inFlight.get(code);
  const job = (async () => {
    const res = await fetch(FREQ_URL(lang.src), { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`Download failed (${res.status})`);
    const text = await res.text();
    const seen = new Set();
    const words = [];
    for (const line of text.split('\n')) {
      const w = line.split(' ')[0]?.trim().toLowerCase();
      if (!w || seen.has(w)) continue;
      if (!/^[\p{L}\p{M}'-]+$/u.test(w)) continue;          // letters only
      if (lang.code !== 'en' && /^[a-z]$/.test(w) && !['a', 'e', 'o', 'y'].includes(w)) continue;
      seen.add(w);
      words.push(w);
      if (words.length >= PLAN_SIZE) break;
    }
    const plan = {
      code, name: lang.name, source: 'FrequencyWords (OpenSubtitles 2018) - github.com/hermitdave/FrequencyWords',
      downloadedAt: new Date().toISOString(), words,
    };
    fs.writeFileSync(planPath(code), JSON.stringify(plan));
    return plan;
  })();
  inFlight.set(code, job);
  try { return await job; } finally { inFlight.delete(code); }
}

// Links to look a word/sign up (opened on the phone in a new tab).
function lookupLinks(lang, word) {
  const w = encodeURIComponent(word);
  if (lang.code === 'asl') return [
    { label: 'SignASL video', url: `https://www.signasl.org/sign/${w.replace(/%20/g, '-')}` },
    { label: 'Handspeak', url: `https://www.handspeak.com/word/search/index.php?id=&q=${w}` },
  ];
  if (lang.code === 'bsl') return [
    { label: 'SignBSL video', url: `https://www.signbsl.com/sign/${w.replace(/%20/g, '-')}` },
  ];
  const tl = lang.code === 'zh' ? 'zh-CN' : lang.code === 'pt-pt' ? 'pt' : lang.code;
  return [
    { label: 'Translate', url: `https://translate.google.com/?sl=${tl}&tl=en&text=${w}` },
    { label: 'Wiktionary', url: `https://en.wiktionary.org/wiki/${w}` },
    { label: 'Hear it (Forvo)', url: `https://forvo.com/word/${w}/` },
  ];
}

module.exports = { LANGUAGES, getLanguage, loadPlan, planStatus, downloadPlan, buildRoadmap, lookupLinks };
