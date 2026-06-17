import { quizRepository } from '../../src/data/repositories/quizRepository';
import { questionRepository } from '../../src/data/repositories/questionRepository';
import { exportEngine } from '../../src/engines/exportEngine';
import { QuestionType, QuizVisibility, TimerMode, TimerExpiryAction, RequeueStrategy, SyncStatus } from '../../src/types/models';

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
  console.log(`PASS: ${message}`);
}

async function runTests() {
  console.log('Running exportEngine unit tests...');

  // Save original repository methods
  const origFindById = quizRepository.findById;
  const origListByQuizSet = questionRepository.listByQuizSet;
  const origListAnswerOptions = questionRepository.listAnswerOptions;
  const origFindFillInBlank = questionRepository.findFillInBlankAnswer;
  const origUpsertQuiz = quizRepository.upsert;
  const origUpsertQuestion = questionRepository.upsertQuestion;
  const origUpsertOption = questionRepository.upsertAnswerOption;
  const origUpsertFib = questionRepository.upsertFillInBlankAnswer;

  // Mock Database Records
  const mockQuiz = {
    id: 'quiz-123',
    user_id: 'user-456',
    title: 'Chemistry 101',
    description: 'Basic introduction',
    visibility: QuizVisibility.PUBLIC,
    timer_mode: TimerMode.NONE,
    timer_seconds: null,
    timer_expiry_action: TimerExpiryAction.AUTO_SUBMIT,
    requeue_strategy: RequeueStrategy.AGGRESSIVE,
    tags: ['chemistry', 'science'],
    question_count: 1,
    attempt_count: 0,
    cover_image_url: null,
    is_cloned: false,
    source_quiz_id: null,
    sync_status: SyncStatus.SYNCED,
    local_updated_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const mockQuestion = {
    id: 'q-999',
    quiz_set_id: 'quiz-123',
    type: QuestionType.SINGLE_CHOICE,
    order_index: 0,
    question_text: 'What is water?',
    explanation: 'H2O',
    image_url: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const mockOption = {
    id: 'opt-777',
    question_id: 'q-999',
    option_text: 'Compound',
    is_correct: true,
    order_index: 0,
  };

  // Setup Mock Implementations
  quizRepository.findById = async (id) => (id === 'quiz-123' ? mockQuiz : null);
  questionRepository.listByQuizSet = async () => [mockQuestion];
  questionRepository.listAnswerOptions = async () => [mockOption];
  questionRepository.findFillInBlankAnswer = async () => null;

  const upsertedQuizzes: any[] = [];
  quizRepository.upsert = async (q) => {
    upsertedQuizzes.push(q);
  };

  const upsertedQuestions: any[] = [];
  questionRepository.upsertQuestion = async (q) => {
    upsertedQuestions.push(q);
  };

  const upsertedOptions: any[] = [];
  questionRepository.upsertAnswerOption = async (o) => {
    upsertedOptions.push(o);
  };

  // Mock global window event dispatcher
  const origWindow = typeof window !== 'undefined' ? window : null;
  const dispatchedEvents: string[] = [];
  if (typeof global !== 'undefined') {
    (global as any).window = {
      dispatchEvent: (event: any) => {
        dispatchedEvents.push(event.type);
      },
      CustomEvent: class {
        type: string;
        constructor(type: string) {
          this.type = type;
        }
      },
    };
  }

  try {
    // 1. Test JSON Export
    const jsonStr = await exportEngine.exportToJson('quiz-123');
    const parsed = JSON.parse(jsonStr);
    assert(parsed.title === 'Chemistry 101', 'Exported JSON title matches');
    assert(parsed.questions.length === 1, 'Exported JSON contains 1 question');
    assert(parsed.questions[0].options.length === 1, 'Exported JSON question has 1 option');
    assert(parsed.questions[0].options[0].option_text === 'Compound', 'Exported JSON option text matches');

    // 2. Test JSON Import
    const importId = await exportEngine.importFromJson(jsonStr, 'user-user');
    assert(typeof importId === 'string' && importId.length > 0, 'Import returned string ID');
    assert(upsertedQuizzes.length === 1, 'Quiz set was inserted');
    assert(upsertedQuizzes[0].title === 'Chemistry 101', 'Imported quiz title matches');
    assert(upsertedQuestions.length === 1, 'Question was inserted');
    assert(upsertedQuestions[0].question_text === 'What is water?', 'Imported question text matches');
    assert(upsertedOptions.length === 1, 'Option was inserted');
    assert(upsertedOptions[0].option_text === 'Compound', 'Imported option text matches');

    // 3. Test CSV Export
    const csvStr = await exportEngine.exportToCsv('quiz-123');
    const csvLines = csvStr.split('\n');
    assert(csvLines.length === 2, 'CSV contains exactly 2 lines');
    assert(csvLines[0].startsWith('Question Text,Type'), 'CSV line 0 is header');
    assert(csvLines[1].includes('What is water?'), 'CSV contains question text');
    assert(csvLines[1].includes('Compound'), 'CSV contains option text');

    // 4. Test CSV Import
    const csvImportId = await exportEngine.importFromCsv(csvStr, 'CSV Import Title', 'user-user');
    assert(typeof csvImportId === 'string' && csvImportId.length > 0, 'CSV Import returned string ID');
    assert(upsertedQuizzes.length === 2, 'Second quiz set was inserted via CSV');
    assert(upsertedQuizzes[1].title === 'CSV Import Title', 'CSV imported quiz title matches');
  } finally {
    // Restore original methods
    quizRepository.findById = origFindById;
    questionRepository.listByQuizSet = origListByQuizSet;
    questionRepository.listAnswerOptions = origListAnswerOptions;
    questionRepository.findFillInBlankAnswer = origFindFillInBlank;
    quizRepository.upsert = origUpsertQuiz;
    questionRepository.upsertQuestion = origUpsertQuestion;
    questionRepository.upsertAnswerOption = origUpsertOption;
    questionRepository.upsertFillInBlankAnswer = origUpsertFib;

    if (origWindow === null && typeof global !== 'undefined') {
      delete (global as any).window;
    }
  }

  console.log('All exportEngine tests completed successfully!');
}

runTests().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
