# Spec 11 — Export/Import System

> **Target files:**  
> - `src/engines/exportEngine.ts`

## Export Formats

| Format | Content | Use Case |
|--------|---------|----------|
| **JSON** | Full quiz set with metadata, questions, options | Backup, transfer |
| **CSV** | Flat table: question, type, options, correct | Spreadsheet editing |

## JSON Export Schema

```typescript
interface ExportedQuizSet {
  _format: 'qizz_export';
  _version: '1.0';
  quiz_set: {
    title: string;
    description: string | null;
    visibility: QuizVisibility;
    timer_mode: TimerMode;
    timer_seconds: number | null;
    timer_expiry_action: TimerExpiryAction;
    requeue_strategy: RequeueStrategy;
    tags: string[];
  };
  questions: Array<{
    type: QuestionType;
    order_index: number;
    question_text: string;
    explanation: string | null;
    answer_options?: Array<{
      option_text: string;
      is_correct: boolean;
      order_index: number;
    }>;
    fill_in_blank?: {
      acceptable_answers: string[];
      is_case_sensitive: boolean;
    };
  }>;
}
```

## CSV Export Format

```csv
question_text,type,option_1,option_2,option_3,option_4,correct_answers,explanation
"What is 2+2?",single_choice,"3","4","5","6","2","Basic math"
"Select prime numbers",multiple_choice,"2","3","4","5","1|2|4","Primes"
"The capital of France is ___",fill_in_blank,,,,,"Paris|paris",""
"Explain gravity",open_ended,,,,,,,""
```

- `correct_answers` for MCQ: pipe-separated 1-based indices
- `correct_answers` for fill-in: pipe-separated acceptable answers

## Export Engine

```typescript
// src/engines/exportEngine.ts

function exportToJSON(quizSet: QuizSet, questions: Question[], answers: AnswerOption[]): string;
function exportToCSV(quizSet: QuizSet, questions: Question[], answers: AnswerOption[]): string;

function importFromJSON(jsonString: string): { quizSet: Partial<QuizSet>; questions: Question[] };
function importFromCSV(csvString: string): { quizSet: Partial<QuizSet>; questions: Question[] };
```

## Import Flow

1. User selects file (.json or .csv) via system file dialog (Tauri)
2. Parse and validate with Zod schema
3. If invalid → show error with specific line/field details
4. If valid → show preview (title, question count, tags)
5. User confirms → create QuizSet + Questions in local DB
6. Queue for cloud sync
7. Show success toast

## Validation

- JSON: Validate against `ExportedQuizSet` Zod schema
- CSV: Validate header row, required columns, question types
- Max file size: 10MB
- Max questions per import: 500
