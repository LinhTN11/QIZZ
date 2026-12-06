import { create } from 'zustand';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { v4 as uuidv4 } from 'uuid';
import {
  assertFirebaseConfigured,
  firebaseAuth,
  firestoreDb,
  stripUndefined,
} from '@/data/firebaseClient';
import { questionRepository } from '@/data/repositories/questionRepository';
import { quizRepository } from '@/data/repositories/quizRepository';
import {
  pkHistoryRepository,
  pullPKHistoryFromFirestore,
  savePKHistoryToFirestore,
} from '@/data/repositories/pkHistoryRepository';
import { fetchRemoteQuizData } from '@/engines/shareEngine';
import {
  calculatePKPoints,
  generateRoomCode,
  rankPKPlayers,
  shuffleArray,
} from '@/engines/pkEngine';
import { scoreAnswer } from '@/engines/scoringEngine';
import { useAuthStore } from '@/stores/authStore';
import { useSRSStore } from '@/stores/srsStore';
import { incrementQuizAttemptCount } from '@/utils/attemptCounter';
import { cacheRemoteQuizLocally, recordQuestionSRSOutcome } from '@/utils/srsReconciler';
import { AnswerOption, FillInBlankAnswer, Question, QuizSet, QuizVisibility, RequeueStrategy, SyncStatus, TimerExpiryAction, TimerMode, User } from '@/types/models';
import {
  PKMatchHistoryItem,
  PKPlayer,
  PKPlayerAnswer,
  PKQuestion,
  PKRoom,
  PKSetupConfig,
} from '@/types/pk';

const STALE_ROOM_MS = 30 * 60 * 1000;
const COUNTDOWN_DURATION_MS = 3000;
const REVEAL_DURATION_MS = 3500;

interface PKState {
  publicRooms: PKRoom[];
  currentRoom: PKRoom | null;
  players: PKPlayer[];
  lastKnownPlayers: PKPlayer[];
  questions: PKQuestion[];
  matchHistory: PKMatchHistoryItem[];
  isHistoryLoading: boolean;
  isLoading: boolean;
  isMatchmaking: boolean;
  error: string | null;

  clearError: () => void;
  loadMatchHistory: (userId: string) => Promise<void>;
  subscribePublicRooms: () => void;
  unsubscribePublicRooms: () => void;
  createRoom: (
    user: User,
    quizSet: QuizSet,
    pkQuestions: PKQuestion[],
    subsetLabel: string,
    config: PKSetupConfig,
  ) => Promise<string>;
  findOrCreateMatchForQuiz: (
    user: User,
    quizSet: QuizSet,
    pkQuestions: PKQuestion[],
    subsetLabel: string,
    config: PKSetupConfig,
  ) => Promise<{ roomId: string; matchedExisting: boolean }>;
  joinRoom: (user: User, roomId: string) => Promise<string>;
  joinRoomByCode: (user: User, roomCode: string) => Promise<string>;
  subscribeRoom: (roomId: string) => void;
  unsubscribeRoom: () => void;
  leaveRoom: (userId: string) => Promise<void>;
  toggleReady: (userId: string) => Promise<void>;
  startMatch: () => Promise<void>;
  advanceToQuestion: (index: number) => Promise<void>;
  revealQuestion: () => Promise<void>;
  finishMatch: () => Promise<void>;
  submitPKAnswer: (
    userId: string,
    questionIndex: number,
    userAnswer: { selectedOptionIds: string[]; textAnswer: string | null },
    elapsedMs: number,
  ) => Promise<void>;
  recordPKOutcome: (user: User, rankedPlayers: PKPlayer[]) => Promise<'win' | 'loss' | 'draw' | null>;
  rematch: (userId: string) => Promise<void>;
  loadQuizBundle: (
    quizSetId: string,
    source: 'local' | 'public',
    mergeQuizIds?: string[],
    childQuizIds?: string[],
  ) => Promise<{
    quizSet: QuizSet;
    questions: Question[];
    answerOptions: AnswerOption[];
    fillInBlankAnswers: FillInBlankAnswer[];
  }>;
}

let publicRoomsUnsub: Unsubscribe | null = null;
let roomUnsub: Unsubscribe | null = null;
let playersUnsub: Unsubscribe | null = null;
let questionsUnsub: Unsubscribe | null = null;
const recordedMatches = new Set<string>();

function mapRoom(id: string, data: Record<string, unknown>): PKRoom {
  return {
    id,
    room_code: String(data.room_code || ''),
    host_id: String(data.host_id || ''),
    host_name: String(data.host_name || 'Host'),
    quiz_set_id: String(data.quiz_set_id || ''),
    quiz_title: String(data.quiz_title || 'Quiz PK'),
    subset_label: String(data.subset_label || ''),
    mode: (data.mode === 'multiplayer' ? 'multiplayer' : '1v1'),
    max_players: Number(data.max_players || 2),
    is_public: Boolean(data.is_public),
    status: data.status as PKRoom['status'],
    time_per_question: Number(data.time_per_question || 20),
    total_questions: Number(data.total_questions || 0),
    current_question_index: Number(data.current_question_index || 0),
    phase_started_at: typeof data.phase_started_at === 'number' ? data.phase_started_at : null,
    phase_ends_at: typeof data.phase_ends_at === 'number' ? data.phase_ends_at : null,
    player_ids: Array.isArray(data.player_ids) ? data.player_ids.map(String) : [],
    player_count: Number(data.player_count || 0),
    winner_id: typeof data.winner_id === 'string' ? data.winner_id : null,
    created_at: String(data.created_at || ''),
    updated_at: String(data.updated_at || ''),
  };
}

function mapPlayer(uid: string, data: Record<string, unknown>): PKPlayer {
  return {
    user_id: uid,
    display_name: String(data.display_name || 'Người chơi'),
    avatar_url: typeof data.avatar_url === 'string' ? data.avatar_url : null,
    is_ready: Boolean(data.is_ready),
    is_host: Boolean(data.is_host),
    score: Number(data.score || 0),
    correct_count: Number(data.correct_count || 0),
    streak: Number(data.streak || 0),
    max_streak: Number(data.max_streak || 0),
    total_time_ms: Number(data.total_time_ms || 0),
    current_question_index: Number(data.current_question_index || 0),
    last_answered_index: typeof data.last_answered_index === 'number' ? data.last_answered_index : -1,
    answers:
      data.answers && typeof data.answers === 'object'
        ? (data.answers as Record<string, PKPlayerAnswer>)
        : {},
    joined_at: String(data.joined_at || ''),
  };
}

function buildInitialPlayer(user: User, isHost: boolean): PKPlayer {
  return {
    user_id: user.id,
    display_name: user.display_name || user.email.split('@')[0] || 'Người chơi',
    avatar_url: user.avatar_url ?? null,
    is_ready: isHost,
    is_host: isHost,
    score: 0,
    correct_count: 0,
    streak: 0,
    max_streak: 0,
    total_time_ms: 0,
    current_question_index: 0,
    last_answered_index: -1,
    answers: {},
    joined_at: new Date().toISOString(),
  };
}

function resolveAuthenticatedUser(user: User): User {
  const fbUser = firebaseAuth.currentUser;
  if (!fbUser) {
    throw new Error(
      'Phiên đăng nhập Firebase chưa sẵn sàng hoặc đã hết hạn. Vui lòng đăng nhập lại để đấu PK.',
    );
  }
  return user.id === fbUser.uid ? user : { ...user, id: fbUser.uid };
}

function isFreshRoom(room: PKRoom): boolean {
  const createdMs = new Date(room.created_at).getTime();
  if (Number.isNaN(createdMs)) return true;
  return Date.now() - createdMs < STALE_ROOM_MS;
}

export const usePKStore = create<PKState>((set, get) => ({
  publicRooms: [],
  currentRoom: null,
  players: [],
  lastKnownPlayers: [],
  questions: [],
  matchHistory: [],
  isHistoryLoading: false,
  isLoading: false,
  isMatchmaking: false,
  error: null,

  clearError() {
    set({ error: null });
  },

  async loadMatchHistory(userId: string) {
    set({ isHistoryLoading: true });
    try {
      const localList = await pkHistoryRepository.listByUser(userId, 20);
      set({ matchHistory: localList });

      if (navigator.onLine) {
        try {
          await pullPKHistoryFromFirestore(userId);
          const refreshed = await pkHistoryRepository.listByUser(userId, 20);
          set({ matchHistory: refreshed });
        } catch {
          // Offline or transient Firestore error: keep local list
        }
      }
    } finally {
      set({ isHistoryLoading: false });
    }
  },

  subscribePublicRooms() {
    try {
      assertFirebaseConfigured();
    } catch {
      return;
    }

    if (publicRoomsUnsub) return;

    const q = query(
      collection(firestoreDb, 'qizz_pk_rooms'),
      where('status', '==', 'waiting'),
      where('is_public', '==', true),
      orderBy('created_at', 'desc'),
      limit(30),
    );

    publicRoomsUnsub = onSnapshot(
      q,
      (snap) => {
        const rooms = snap.docs
          .map((d) => mapRoom(d.id, d.data()))
          .filter((r) => isFreshRoom(r) && r.player_count < r.max_players);
        set({ publicRooms: rooms });
      },
      (err) => {
        set({ error: err.message });
      },
    );
  },

  unsubscribePublicRooms() {
    if (publicRoomsUnsub) {
      publicRoomsUnsub();
      publicRoomsUnsub = null;
    }
  },

  async createRoom(user, quizSet, pkQuestions, subsetLabel, config) {
    assertFirebaseConfigured();
    const authUser = resolveAuthenticatedUser(user);
    if (pkQuestions.length === 0) {
      throw new Error('Bộ đề hoặc khoảng câu đã chọn không có câu hỏi trắc nghiệm/điền từ hợp lệ để đấu PK.');
    }

    set({ isLoading: true, error: null });

    try {
      const roomId = uuidv4();
      const roomCode = generateRoomCode();
      const now = new Date().toISOString();

      const room: PKRoom = {
        id: roomId,
        room_code: roomCode,
        host_id: authUser.id,
        host_name: authUser.display_name || authUser.email.split('@')[0] || 'Chủ phòng',
        quiz_set_id: quizSet.id,
        quiz_title: quizSet.title,
        subset_label: subsetLabel,
        mode: config.mode,
        max_players: config.mode === '1v1' ? 2 : Math.max(2, Math.min(8, config.maxPlayers)),
        is_public: config.isPublic,
        status: 'waiting',
        time_per_question: config.timePerQuestion,
        total_questions: pkQuestions.length,
        current_question_index: 0,
        phase_started_at: null,
        phase_ends_at: null,
        player_ids: [authUser.id],
        player_count: 1,
        winner_id: null,
        created_at: now,
        updated_at: now,
      };

      const hostPlayer = buildInitialPlayer(authUser, true);

      const batch = writeBatch(firestoreDb);
      batch.set(doc(firestoreDb, 'qizz_pk_rooms', roomId), stripUndefined({ ...room }));
      batch.set(
        doc(firestoreDb, 'qizz_pk_rooms', roomId, 'data', 'questions'),
        { items: pkQuestions.map((q) => stripUndefined({ ...q })) },
      );
      batch.set(
        doc(firestoreDb, 'qizz_pk_rooms', roomId, 'players', authUser.id),
        stripUndefined({ ...hostPlayer }),
      );
      await batch.commit();

      set({
        currentRoom: room,
        players: [hostPlayer],
        questions: pkQuestions,
        isLoading: false,
      });

      return roomId;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Không thể tạo phòng PK.';
      set({ error: message, isLoading: false });
      throw err;
    }
  },

  async findOrCreateMatchForQuiz(user, quizSet, pkQuestions, subsetLabel, config) {
    assertFirebaseConfigured();
    const authUser = resolveAuthenticatedUser(user);
    set({ isMatchmaking: true, error: null });

    try {
      const snap = await getDocs(
        query(
          collection(firestoreDb, 'qizz_pk_rooms'),
          where('status', '==', 'waiting'),
          where('is_public', '==', true),
          where('quiz_set_id', '==', quizSet.id),
          orderBy('created_at', 'desc'),
          limit(10),
        ),
      );

      const candidate = snap.docs
        .map((d) => mapRoom(d.id, d.data()))
        .find(
          (r) =>
            isFreshRoom(r) &&
            r.host_id !== authUser.id &&
            r.mode === config.mode &&
            r.player_count < r.max_players,
        );

      if (candidate) {
        const joinedId = await get().joinRoom(authUser, candidate.id);
        set({ isMatchmaking: false });
        return { roomId: joinedId, matchedExisting: true };
      }

      const createdId = await get().createRoom(authUser, quizSet, pkQuestions, subsetLabel, {
        ...config,
        isPublic: true,
      });
      set({ isMatchmaking: false });
      return { roomId: createdId, matchedExisting: false };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Không thể ghép trận.';
      set({ error: message, isMatchmaking: false });
      throw err;
    }
  },

  async joinRoom(user, roomId) {
    assertFirebaseConfigured();
    const authUser = resolveAuthenticatedUser(user);
    set({ isLoading: true, error: null });

    try {
      const roomRef = doc(firestoreDb, 'qizz_pk_rooms', roomId);
      const playerRef = doc(firestoreDb, 'qizz_pk_rooms', roomId, 'players', authUser.id);

      await runTransaction(firestoreDb, async (tx) => {
        const roomSnap = await tx.get(roomRef);
        if (!roomSnap.exists()) {
          throw new Error('Phòng PK không tồn tại hoặc đã đóng.');
        }

        const room = mapRoom(roomSnap.id, roomSnap.data());
        const alreadyInRoom = room.player_ids.includes(authUser.id);

        if (!alreadyInRoom) {
          if (room.status !== 'waiting') {
            throw new Error('Trận đấu đã bắt đầu hoặc kết thúc.');
          }
          if (room.player_count >= room.max_players) {
            throw new Error('Phòng PK đã đủ người.');
          }

          const nextIds = [...room.player_ids, authUser.id];
          tx.update(roomRef, {
            player_ids: nextIds,
            player_count: nextIds.length,
            updated_at: new Date().toISOString(),
          });
          tx.set(playerRef, stripUndefined({ ...buildInitialPlayer(authUser, false) }));
        }
      });

      const qSnap = await getDoc(doc(firestoreDb, 'qizz_pk_rooms', roomId, 'data', 'questions'));
      const questions = qSnap.exists() && Array.isArray(qSnap.data().items)
        ? (qSnap.data().items as PKQuestion[])
        : [];

      set({ questions, isLoading: false });
      return roomId;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Không thể tham gia phòng PK.';
      set({ error: message, isLoading: false });
      throw err;
    }
  },

  async joinRoomByCode(user, roomCode) {
    assertFirebaseConfigured();
    const authUser = resolveAuthenticatedUser(user);
    const normalized = roomCode.trim().toUpperCase();
    if (!normalized) {
      throw new Error('Vui lòng nhập mã phòng.');
    }

    set({ isLoading: true, error: null });
    try {
      const snap = await getDocs(
        query(
          collection(firestoreDb, 'qizz_pk_rooms'),
          where('room_code', '==', normalized),
          where('status', '==', 'waiting'),
          limit(1),
        ),
      );

      if (snap.empty) {
        throw new Error('Không tìm thấy phòng đang chờ với mã này.');
      }

      return await get().joinRoom(authUser, snap.docs[0].id);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Không thể vào phòng.';
      set({ error: message, isLoading: false });
      throw err;
    }
  },

  subscribeRoom(roomId) {
    assertFirebaseConfigured();
    get().unsubscribeRoom();

    const roomRef = doc(firestoreDb, 'qizz_pk_rooms', roomId);
    const playersRef = collection(firestoreDb, 'qizz_pk_rooms', roomId, 'players');
    const questionsRef = doc(firestoreDb, 'qizz_pk_rooms', roomId, 'data', 'questions');

    questionsUnsub = onSnapshot(
      questionsRef,
      (qSnap) => {
        if (qSnap.exists() && Array.isArray(qSnap.data().items)) {
          set({ questions: qSnap.data().items as PKQuestion[] });
        }
      },
      (err) => {
        set({ error: err.message });
      },
    );

    roomUnsub = onSnapshot(
      roomRef,
      (snap) => {
        if (!snap.exists()) {
          set({ currentRoom: null, error: 'Phòng PK không còn tồn tại.' });
          return;
        }
        const nextRoom = mapRoom(snap.id, snap.data());
        set({ currentRoom: nextRoom });
      },
      (err) => {
        set({ error: err.message });
      },
    );

    playersUnsub = onSnapshot(
      playersRef,
      (snap) => {
        const list = snap.docs
          .map((d) => mapPlayer(d.id, d.data()))
          .sort((a, b) => a.joined_at.localeCompare(b.joined_at));

        const prevKnown = get().lastKnownPlayers;
        const roomStatus = get().currentRoom?.status;
        let nextKnown = list;

        if (roomStatus && roomStatus !== 'waiting') {
          const mergedMap = new Map<string, PKPlayer>();
          for (const p of prevKnown) {
            mergedMap.set(p.user_id, p);
          }
          for (const p of list) {
            mergedMap.set(p.user_id, p);
          }
          nextKnown = Array.from(mergedMap.values()).sort((a, b) =>
            a.joined_at.localeCompare(b.joined_at),
          );
        }

        set({ players: list, lastKnownPlayers: nextKnown });
      },
      (err) => {
        set({ error: err.message });
      },
    );
  },

  unsubscribeRoom() {
    if (roomUnsub) {
      roomUnsub();
      roomUnsub = null;
    }
    if (playersUnsub) {
      playersUnsub();
      playersUnsub = null;
    }
    if (questionsUnsub) {
      questionsUnsub();
      questionsUnsub = null;
    }
    set({ currentRoom: null, players: [], lastKnownPlayers: [], questions: [] });
  },

  async leaveRoom(userId) {
    const room = get().currentRoom;
    const currentPlayers = get().players;
    get().unsubscribeRoom();

    if (!room) return;
    if (room.status === 'finished' || room.status === 'cancelled') {
      return;
    }

    try {
      const roomRef = doc(firestoreDb, 'qizz_pk_rooms', room.id);
      const remaining = currentPlayers.filter((p) => p.user_id !== userId);

      await deleteDoc(doc(firestoreDb, 'qizz_pk_rooms', room.id, 'players', userId)).catch(() => undefined);

      if (remaining.length === 0) {
        await updateDoc(roomRef, {
          status: 'cancelled',
          player_ids: [],
          player_count: 0,
          updated_at: new Date().toISOString(),
        }).catch(() => undefined);
      } else {
        const nextHost = room.host_id === userId ? remaining[0] : null;
        if (nextHost) {
          await updateDoc(doc(firestoreDb, 'qizz_pk_rooms', room.id, 'players', nextHost.user_id), {
            is_host: true,
            is_ready: true,
          }).catch(() => undefined);
        }
        await updateDoc(roomRef, {
          ...(nextHost ? { host_id: nextHost.user_id, host_name: nextHost.display_name } : {}),
          player_ids: remaining.map((p) => p.user_id),
          player_count: remaining.length,
          ...(room.status !== 'waiting' && remaining.length < 2
            ? { status: 'finished', winner_id: remaining[0].user_id }
            : {}),
          updated_at: new Date().toISOString(),
        }).catch(() => undefined);
      }
    } catch {
      // Ignore cleanup errors on leave
    }
  },

  async toggleReady(userId) {
    const room = get().currentRoom;
    const player = get().players.find((p) => p.user_id === userId);
    if (!room || !player) return;

    await updateDoc(doc(firestoreDb, 'qizz_pk_rooms', room.id, 'players', userId), {
      is_ready: !player.is_ready,
    });
  },

  async startMatch() {
    const room = get().currentRoom;
    if (!room) return;
    const nowMs = Date.now();
    await updateDoc(doc(firestoreDb, 'qizz_pk_rooms', room.id), {
      status: 'countdown',
      current_question_index: 0,
      phase_started_at: nowMs,
      phase_ends_at: nowMs + COUNTDOWN_DURATION_MS,
      updated_at: new Date().toISOString(),
    });
  },

  async advanceToQuestion(index) {
    const room = get().currentRoom;
    if (!room) return;
    if (index >= room.total_questions) {
      await get().finishMatch();
      return;
    }

    const nowMs = Date.now();
    await updateDoc(doc(firestoreDb, 'qizz_pk_rooms', room.id), {
      status: 'playing',
      current_question_index: index,
      phase_started_at: nowMs,
      phase_ends_at: nowMs + room.time_per_question * 1000,
      updated_at: new Date().toISOString(),
    });
  },

  async revealQuestion() {
    const room = get().currentRoom;
    if (!room || room.status !== 'playing') return;
    const nowMs = Date.now();
    await updateDoc(doc(firestoreDb, 'qizz_pk_rooms', room.id), {
      status: 'question_reveal',
      phase_started_at: nowMs,
      phase_ends_at: nowMs + REVEAL_DURATION_MS,
      updated_at: new Date().toISOString(),
    });
  },

  async finishMatch() {
    const room = get().currentRoom;
    const players = get().players;
    if (!room || room.status === 'finished') return;

    const ranked = rankPKPlayers(players);
    const isTopTie =
      ranked.length >= 2 &&
      ranked[0].score === ranked[1].score &&
      ranked[0].correct_count === ranked[1].correct_count &&
      ranked[0].total_time_ms === ranked[1].total_time_ms;

    await updateDoc(doc(firestoreDb, 'qizz_pk_rooms', room.id), {
      status: 'finished',
      winner_id: isTopTie ? null : (ranked[0]?.user_id ?? null),
      phase_started_at: Date.now(),
      phase_ends_at: null,
      updated_at: new Date().toISOString(),
    });
  },

  async submitPKAnswer(userId, questionIndex, userAnswer, elapsedMs) {
    const { currentRoom, players, questions } = get();
    if (!currentRoom || currentRoom.status !== 'playing') return;

    const player = players.find((p) => p.user_id === userId);
    const pkQ = questions[questionIndex];
    if (!player || !pkQ) return;
    if (player.answers[String(questionIndex)]) return;

    const qModel: Question = {
      id: pkQ.id,
      quiz_set_id: pkQ.quiz_set_id,
      type: pkQ.type,
      order_index: pkQ.order_index,
      question_text: pkQ.question_text,
      explanation: pkQ.explanation,
      image_url: pkQ.image_url,
      created_at: currentRoom.created_at,
      updated_at: currentRoom.updated_at,
    };

    const result = scoreAnswer(qModel, pkQ.options, pkQ.fill_in_blank, userAnswer);
    const safeElapsedMs = Math.max(100, Math.min(elapsedMs, currentRoom.time_per_question * 1000));
    const { points, nextStreak } = calculatePKPoints(
      result.isCorrect,
      safeElapsedMs,
      currentRoom.time_per_question,
      player.streak,
    );

    const answerRecord: PKPlayerAnswer = {
      question_id: pkQ.id,
      question_index: questionIndex,
      selected_option_ids: userAnswer.selectedOptionIds,
      text_answer: userAnswer.textAnswer,
      is_correct: result.isCorrect,
      points_earned: points,
      time_ms: safeElapsedMs,
      answered_at: new Date().toISOString(),
    };

    await updateDoc(doc(firestoreDb, 'qizz_pk_rooms', currentRoom.id, 'players', userId), {
      score: player.score + points,
      correct_count: player.correct_count + (result.isCorrect ? 1 : 0),
      streak: nextStreak,
      max_streak: Math.max(player.max_streak, nextStreak),
      total_time_ms: player.total_time_ms + safeElapsedMs,
      current_question_index: questionIndex,
      last_answered_index: questionIndex,
      [`answers.${questionIndex}`]: stripUndefined({ ...answerRecord }),
    });
  },

  async recordPKOutcome(user, rankedPlayers) {
    const room = get().currentRoom;
    const pkQuestions = get().questions;
    const lastKnownPlayers = get().lastKnownPlayers;
    if (!room || room.status !== 'finished') return null;

    // Merge current players with lastKnownPlayers so disconnect wins still know opponent names/scores
    const playerMap = new Map<string, PKPlayer>();
    for (const p of lastKnownPlayers) {
      playerMap.set(p.user_id, p);
    }
    for (const p of rankedPlayers) {
      playerMap.set(p.user_id, p);
    }
    const effectiveRanked = rankPKPlayers(Array.from(playerMap.values()));

    if (effectiveRanked.length < 2 && room.winner_id !== user.id) {
      return null;
    }

    const stableStamp = room.phase_started_at ?? room.created_at;
    const matchId = `${room.id}_${stableStamp}`;
    if (recordedMatches.has(matchId)) return null;
    recordedMatches.add(matchId);

    const existingRecord = await pkHistoryRepository.findById(matchId).catch(() => null);
    if (existingRecord) {
      return existingRecord.outcome;
    }

    const meIndex = effectiveRanked.findIndex((p) => p.user_id === user.id);
    if (meIndex === -1) return null;
    const me = effectiveRanked[meIndex];

    const top = effectiveRanked[0];
    const isTopTie =
      effectiveRanked.length >= 2 &&
      effectiveRanked[0].score === effectiveRanked[1].score &&
      effectiveRanked[0].correct_count === effectiveRanked[1].correct_count &&
      effectiveRanked[0].total_time_ms === effectiveRanked[1].total_time_ms;

    let outcome: 'win' | 'loss' | 'draw' = 'loss';
    if (isTopTie && me.score === top.score) {
      outcome = 'draw';
    } else if (room.winner_id === user.id || top.user_id === user.id) {
      outcome = 'win';
    }

    const nowIso = new Date().toISOString();
    const totalQuestions = Math.max(room.total_questions, Object.keys(me.answers || {}).length, 1);
    const accuracy = Math.round((me.correct_count / totalQuestions) * 100);
    const opponents = effectiveRanked
      .filter((p) => p.user_id !== user.id)
      .map((p) => ({ display_name: p.display_name, score: p.score }));

    const historyItem: PKMatchHistoryItem = {
      id: matchId,
      user_id: user.id,
      room_id: room.id,
      quiz_set_id: room.quiz_set_id,
      quiz_title: room.quiz_title,
      subset_label: room.subset_label || null,
      mode: room.mode,
      outcome,
      my_score: me.score,
      my_correct: me.correct_count,
      total_questions: room.total_questions,
      accuracy,
      rank: meIndex + 1,
      player_count: Math.max(effectiveRanked.length, room.player_count, 2),
      opponents,
      finished_at: nowIso,
    };

    try {
      await pkHistoryRepository.upsert(historyItem);
      const updatedHistory = await pkHistoryRepository.listByUser(user.id, 20);
      set({ matchHistory: updatedHistory });
    } catch {
      // Ignore local history write failure
    }

    try {
      await useAuthStore.getState().patchUser({
        pk_wins: (user.pk_wins ?? 0) + (outcome === 'win' ? 1 : 0),
        pk_losses: (user.pk_losses ?? 0) + (outcome === 'loss' ? 1 : 0),
        pk_draws: (user.pk_draws ?? 0) + (outcome === 'draw' ? 1 : 0),
        updated_at: nowIso,
      });

      await setDoc(
        doc(firestoreDb, 'qizz_profiles', user.id),
        {
          pk_wins: increment(outcome === 'win' ? 1 : 0),
          pk_losses: increment(outcome === 'loss' ? 1 : 0),
          pk_draws: increment(outcome === 'draw' ? 1 : 0),
          pk_matches: increment(1),
          updated_at: nowIso,
        },
        { merge: true },
      );

      await savePKHistoryToFirestore(historyItem);
    } catch {
      // Ignore stats update errors offline
    }

    // Feed PK answered questions into FSRS + cache room questions locally for SRS Review
    try {
      const answeredEntries = Object.values(me.answers || {});
      if (answeredEntries.length > 0 && pkQuestions.length > 0) {
        const questionModels: Question[] = pkQuestions.map((pkQ) => ({
          id: pkQ.id,
          quiz_set_id: pkQ.quiz_set_id || room.quiz_set_id,
          type: pkQ.type,
          order_index: pkQ.order_index,
          question_text: pkQ.question_text,
          explanation: pkQ.explanation,
          image_url: pkQ.image_url,
          created_at: room.created_at,
          updated_at: room.updated_at,
        }));
        const allOpts = pkQuestions.flatMap((pkQ) => pkQ.options || []);
        const allFibs = pkQuestions
          .map((pkQ) => pkQ.fill_in_blank)
          .filter((fib): fib is FillInBlankAnswer => fib !== null);

        const stubQuizSet: QuizSet = {
          id: room.quiz_set_id,
          user_id: room.host_id,
          title: room.quiz_title,
          description: null,
          visibility: QuizVisibility.PUBLIC,
          timer_mode: TimerMode.PER_QUESTION,
          timer_seconds: room.time_per_question,
          timer_expiry_action: TimerExpiryAction.AUTO_SUBMIT,
          requeue_strategy: RequeueStrategy.NONE,
          tags: [],
          question_count: pkQuestions.length,
          attempt_count: 0,
          cover_image_url: null,
          is_cloned: false,
          source_quiz_id: null,
          parent_quiz_id: null,
          sync_status: SyncStatus.SYNCED,
          local_updated_at: room.updated_at,
          created_at: room.created_at,
          updated_at: room.updated_at,
        };

        await cacheRemoteQuizLocally(stubQuizSet, questionModels, allOpts, allFibs, user.id);

        const qMap = new Map(pkQuestions.map((q) => [q.id, q]));
        for (const ans of answeredEntries) {
          const pkQ = qMap.get(ans.question_id);
          await recordQuestionSRSOutcome({
            userId: user.id,
            questionId: ans.question_id,
            quizSetId: pkQ?.quiz_set_id || room.quiz_set_id,
            questionType: pkQ?.type,
            isCorrect: ans.is_correct,
            reviewedAt: ans.answered_at || nowIso,
          });
        }

        await Promise.all([
          useSRSStore.getState().fetchDueCards(user.id),
          useSRSStore.getState().fetchAllCards(user.id),
        ]).catch(() => undefined);
      }
    } catch {
      // Non-fatal SRS linkage error
    }

    try {
      await incrementQuizAttemptCount(room.quiz_set_id);
    } catch {
      // Non-fatal attempt count update error
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('qizz:data-synced'));
      window.dispatchEvent(new CustomEvent('qizz:sync-requested'));
    }

    return outcome;
  },

  async rematch(userId) {
    const { currentRoom, players, questions } = get();
    if (!currentRoom || currentRoom.host_id !== userId) return;

    const reshuffled = shuffleArray(questions).map((q, idx) => ({
      ...q,
      order_index: idx,
      options: shuffleArray(q.options),
    }));

    const batch = writeBatch(firestoreDb);
    batch.set(
      doc(firestoreDb, 'qizz_pk_rooms', currentRoom.id, 'data', 'questions'),
      { items: reshuffled.map((q) => stripUndefined({ ...q })) },
    );

    for (const p of players) {
      batch.update(doc(firestoreDb, 'qizz_pk_rooms', currentRoom.id, 'players', p.user_id), {
        is_ready: p.is_host,
        score: 0,
        correct_count: 0,
        streak: 0,
        max_streak: 0,
        total_time_ms: 0,
        current_question_index: 0,
        last_answered_index: -1,
        answers: {},
      });
    }

    batch.update(doc(firestoreDb, 'qizz_pk_rooms', currentRoom.id), {
      status: 'waiting',
      current_question_index: 0,
      phase_started_at: null,
      phase_ends_at: null,
      winner_id: null,
      updated_at: new Date().toISOString(),
    });

    await batch.commit();
    set({ questions: reshuffled });
  },

  async loadQuizBundle(quizSetId, source, mergeQuizIds = [], childQuizIds = []) {
    if (source === 'public') {
      if (childQuizIds.length === 0) {
        return await fetchRemoteQuizData(quizSetId);
      }
      const parentData = await fetchRemoteQuizData(quizSetId);
      const questions: Question[] = [];
      const answerOptions: AnswerOption[] = [];
      const fillInBlankAnswers: FillInBlankAnswer[] = [];
      for (const cid of childQuizIds) {
        const childData = await fetchRemoteQuizData(cid);
        questions.push(...childData.questions);
        answerOptions.push(...childData.answerOptions);
        fillInBlankAnswers.push(...childData.fillInBlankAnswers);
      }
      return {
        quizSet: parentData.quizSet,
        questions,
        answerOptions,
        fillInBlankAnswers,
      };
    }

    const quizSet = await quizRepository.findById(quizSetId);
    if (!quizSet) {
      return await fetchRemoteQuizData(quizSetId);
    }

    const baseIds = childQuizIds.length > 0 ? childQuizIds : [quizSetId];
    const allIds = Array.from(new Set([...baseIds, ...mergeQuizIds]));
    const bundle = await questionRepository.loadQuizBundleByQuizSets(allIds);

    return {
      quizSet,
      questions: bundle.questions,
      answerOptions: bundle.answerOptions,
      fillInBlankAnswers: bundle.fillInBlankAnswers,
    };
  },
}));
