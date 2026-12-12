import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Brain, CheckCircle2, Flame, Lightbulb, RotateCcw, Sparkles, Trophy, XCircle } from 'lucide-react';

type QuizQuestion = { prompt: string; options: string[]; answer: number; why: string };

const QUESTION_BANK: QuizQuestion[] = [
  { prompt: 'Choose the natural sentence.', options: ['I am having 16 years.', 'I am 16 years old.', 'I have 16 years old.'], answer: 1, why: 'Age is expressed with “I am … years old”.' },
  { prompt: 'What is the opposite of “generous”?', options: ['Selfish', 'Helpful', 'Kind'], answer: 0, why: '“Selfish” means unwilling to share or give.' },
  { prompt: 'Complete: She ___ to college every day.', options: ['go', 'going', 'goes'], answer: 2, why: 'With he, she or it in the simple present, use “goes”.' },
  { prompt: 'Which is a polite request?', options: ['Give me water.', 'Could I have some water, please?', 'Water now.'], answer: 1, why: '“Could I have…?” is a polite way to ask.' },
  { prompt: 'Choose the correct past tense.', options: ['I goed home.', 'I went home.', 'I go home yesterday.'], answer: 1, why: '“Went” is the past tense of “go”.' },
  { prompt: 'Choose the correct article: I saw ___ elephant.', options: ['a', 'an', 'the'], answer: 1, why: 'Use “an” before a vowel sound.' },
  { prompt: 'Which word means “very tired”?', options: ['Exhausted', 'Excited', 'Curious'], answer: 0, why: '“Exhausted” means extremely tired.' },
  { prompt: 'Complete: They have lived here ___ 2020.', options: ['for', 'since', 'from'], answer: 1, why: 'Use “since” with a starting point in time.' },
  { prompt: 'Choose the correct spelling.', options: ['Definately', 'Definitely', 'Definitly'], answer: 1, why: 'The correct spelling is “definitely”.' },
  { prompt: 'Which sentence is in the future tense?', options: ['I visited tomorrow.', 'I visit yesterday.', 'I will visit tomorrow.'], answer: 2, why: '“Will visit” expresses a future action.' },
  { prompt: 'Choose the synonym of “rapid”.', options: ['Slow', 'Quick', 'Quiet'], answer: 1, why: '“Rapid” means fast or quick.' },
  { prompt: 'Complete: If it rains, we ___ indoors.', options: ['stay', 'stayed', 'staying'], answer: 0, why: 'In a first conditional, use present simple after “if”.' },
  { prompt: 'Which is a question tag? “You are ready, ___?”', options: ['are you', 'aren’t you', 'isn’t it'], answer: 1, why: 'A positive statement usually takes a negative tag.' },
  { prompt: 'Choose the correct preposition: good ___ mathematics.', options: ['in', 'at', 'on'], answer: 1, why: 'The natural phrase is “good at”.' },
  { prompt: 'What is the plural of “child”?', options: ['Childs', 'Childes', 'Children'], answer: 2, why: '“Children” is the irregular plural of “child”.' },
  { prompt: 'Choose the correct sentence.', options: ['She doesn’t like tea.', 'She don’t likes tea.', 'She doesn’t likes tea.'], answer: 0, why: 'After “doesn’t”, use the base verb “like”.' },
  { prompt: 'What does “borrow” mean?', options: ['Give something forever', 'Take something temporarily', 'Buy something'], answer: 1, why: 'To borrow is to take something and return it later.' },
  { prompt: 'Complete: I have ___ finished my homework.', options: ['yet', 'already', 'tomorrow'], answer: 1, why: '“Already” means something has happened before now.' },
  { prompt: 'Which word is an adjective?', options: ['Beautiful', 'Quickly', 'Happiness'], answer: 0, why: '“Beautiful” describes a noun, so it is an adjective.' },
  { prompt: 'Choose the correct comparative form of “good”.', options: ['Gooder', 'More good', 'Better'], answer: 2, why: '“Better” is the irregular comparative of “good”.' },
  { prompt: 'Which phrase is best when you do not understand?', options: ['Say again fast.', 'Could you explain that, please?', 'I no understand.'], answer: 1, why: 'This is a polite and natural way to ask for clarification.' },
  { prompt: 'Complete: Neither of the answers ___ correct.', options: ['are', 'is', 'be'], answer: 1, why: '“Neither” is treated as singular in standard usage.' },
  { prompt: 'What is the opposite of “ancient”?', options: ['Modern', 'Historic', 'Old'], answer: 0, why: '“Modern” means relating to the present or recent times.' },
  { prompt: 'Choose the correct reported speech: He said, “I am busy.”', options: ['He said he is busy.', 'He said he was busy.', 'He said I was busy.'], answer: 1, why: 'In reported speech, “am” commonly shifts back to “was”.' },
  { prompt: 'Complete: The book ___ I borrowed was interesting.', options: ['who', 'where', 'that'], answer: 2, why: 'Use “that” or “which” to refer to a thing.' },
];

function createRound(previous: QuizQuestion[] = []): QuizQuestion[] {
  const previousPrompts = new Set(previous.map((question) => question.prompt));
  const fresh = QUESTION_BANK.filter((question) => !previousPrompts.has(question.prompt));
  const pool = fresh.length >= 5 ? fresh : QUESTION_BANK;
  return [...pool].sort(() => Math.random() - 0.5).slice(0, 5);
}

export function PlayWorkspace() {
  const [questions, setQuestions] = useState<QuizQuestion[]>(() => QUESTION_BANK.slice(0, 5));
  useEffect(() => { setQuestions(createRound()); }, []);
  const [index, setIndex] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);
  const [streak, setStreak] = useState(() => typeof window === 'undefined' ? 0 : Number(window.localStorage.getItem('nameless_play_streak') || 0));
  const question = questions[index];
  const progress = useMemo(() => Math.round(((index + (choice !== null || finished ? 1 : 0)) / questions.length) * 100), [index, choice, finished]);

  const answer = (option: number) => {
    if (choice !== null) return;
    setChoice(option);
    if (option === question.answer) setScore((value) => value + 1);
  };
  const next = () => {
    if (index === questions.length - 1) {
      setFinished(true);
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      localStorage.setItem('nameless_play_streak', String(nextStreak));
    } else {
      setIndex((value) => value + 1);
      setChoice(null);
    }
  };
  const restart = () => { setQuestions((previous) => createRound(previous)); setIndex(0); setChoice(null); setScore(0); setFinished(false); };

  return (
    <div className="h-full overflow-y-auto px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><div className="mb-2 inline-flex items-center gap-2 rounded-full border border-amber-400/25 bg-amber-500/10 px-3 py-1 text-[11px] font-semibold text-amber-700 dark:text-amber-200"><Sparkles className="h-3.5 w-3.5" /> NAMELESS LABS · PLAY</div><h1 className="font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-3xl">A little play. A sharper mind.</h1><p className="mt-1 text-sm text-zinc-500">Quick challenges that make learning feel less like homework.</p></div>
          <div className="flex items-center gap-2 rounded-xl border border-orange-400/20 bg-orange-500/[0.07] px-3 py-2 text-xs font-semibold text-orange-700 dark:text-orange-200"><Flame className="h-4 w-4" /> {streak} completed rounds</div>
        </div>

        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_260px]">
          <section className="squircle-card border border-zinc-200/80 bg-white/90 p-5 dark:border-white/[0.08] dark:bg-[#101016]/90 sm:p-7">
            {!finished ? <>
              <div className="mb-5 flex items-center justify-between"><span className="text-xs font-semibold text-zinc-500">DAILY BRAIN BREAK</span><span className="font-mono text-xs text-zinc-400">{index + 1} / {questions.length}</span></div>
              <div className="mb-6 h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-white/[0.07]"><div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-indigo-400 transition-all duration-500" style={{ width: progress + '%' }} /></div>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-500/10 text-violet-600 dark:text-violet-300"><Brain className="h-6 w-6" /></div>
              <h2 className="mb-5 text-xl font-semibold text-zinc-900 dark:text-white">{question.prompt}</h2>
              <div className="space-y-2.5">{question.options.map((option, optionIndex) => {
                const selected = choice === optionIndex;
                const correct = choice !== null && optionIndex === question.answer;
                const wrong = selected && optionIndex !== question.answer;
                return <button key={option} onClick={() => answer(optionIndex)} disabled={choice !== null} className={`flex w-full items-center justify-between rounded-2xl border px-4 py-3.5 text-left text-sm transition ${correct ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200' : wrong ? 'border-rose-400/40 bg-rose-500/10 text-rose-700 dark:text-rose-200' : 'border-zinc-200 bg-white/70 text-zinc-700 hover:border-violet-400/50 dark:border-white/10 dark:bg-white/[0.03] dark:text-zinc-200'} disabled:cursor-default`}><span>{option}</span>{correct && <CheckCircle2 className="h-4 w-4" />}{wrong && <XCircle className="h-4 w-4" />}</button>;
              })}</div>
              {choice !== null && <div className="mt-4 rounded-2xl border border-violet-400/20 bg-violet-500/[0.06] p-4"><p className="text-xs font-semibold text-violet-700 dark:text-violet-200">{choice === question.answer ? 'Nice one! ✨' : 'Good try — that is how we learn.'}</p><p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">{question.why}</p><button onClick={next} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500">{index === questions.length - 1 ? 'See results' : 'Next question'} <ArrowRight className="h-3.5 w-3.5" /></button></div>}
            </> : <div className="flex min-h-[390px] flex-col items-center justify-center text-center"><div className="mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-amber-500/10 text-amber-500"><Trophy className="h-8 w-8" /></div><p className="text-xs font-semibold uppercase tracking-widest text-violet-600 dark:text-violet-300">Round complete</p><h2 className="mt-2 text-3xl font-bold text-zinc-900 dark:text-white">{score} / {questions.length}</h2><p className="mt-2 max-w-sm text-sm text-zinc-500">{score === questions.length ? 'Perfect round. You are on fire!' : 'Every round makes you better. Keep going!'}</p><button onClick={restart} className="mt-6 inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-xs font-semibold text-white hover:bg-violet-500"><RotateCcw className="h-4 w-4" /> Play again</button></div>}
          </section>

          <aside className="space-y-3">
            <div className="squircle-card border border-zinc-200/80 bg-white/80 p-4 dark:border-white/[0.08] dark:bg-[#101016]/80"><div className="mb-2 flex items-center gap-2 text-amber-600 dark:text-amber-300"><Flame className="h-4 w-4" /><span className="text-xs font-semibold">Your progress</span></div><p className="text-2xl font-bold text-zinc-900 dark:text-white">{streak}</p><p className="text-[11px] text-zinc-500">Completed quiz rounds on this browser</p></div>
            <div className="squircle-card border border-zinc-200/80 bg-white/80 p-4 dark:border-white/[0.08] dark:bg-[#101016]/80"><div className="mb-2 flex items-center gap-2 text-violet-600 dark:text-violet-300"><Lightbulb className="h-4 w-4" /><span className="text-xs font-semibold">More ways to play</span></div><p className="text-sm font-semibold text-zinc-900 dark:text-white">Coming up next</p><ul className="mt-3 space-y-2 text-xs text-zinc-500"><li>• Word of the day</li><li>• Telugu-to-English quickfire</li><li>• Logic and memory puzzles</li><li>• Friendly AI trivia battle</li></ul></div>
            <div className="rounded-2xl border border-emerald-400/20 bg-emerald-500/[0.06] p-4"><p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">Small steps count</p><p className="mt-1 text-xs leading-relaxed text-zinc-500">A five-minute brain break can be a good start. No pressure to be perfect.</p></div>
          </aside>
        </div>
      </div>
    </div>
  );
}
