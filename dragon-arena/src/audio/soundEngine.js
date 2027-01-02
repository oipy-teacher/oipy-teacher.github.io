/**
 * 竜の星庭 — 完全オフライン Web Audio シンセ＆サウンドエンジン
 *
 * 設計方針:
 * - 外部音声ファイル不要（Web Audio API のみで完全オフライン動作）
 * - マスターバス → 空間系（闘技場残響 Convolver + ステレオピンポンディレイ）
 *   → BGMサブバス（ダッキング専用段分離） / SEサブバス → マスターコンプレッサー
 * - BGM 5曲（title / training / battle / boss / victory）を先読みスケジューラでシームレスループ再生
 *   全小節に「低音・和音・リズム推進・旋律/対旋律」を重ね、単音小節ゼロ・金物常時連打ゼロを徹底
 * - 全26種の迫力SEを「低域衝撃＋中域の芯＋高域質感＋空間余韻」の多層物理シンセで生成
 */

const NOTE_INDEX = {
  C: 0, 'C#': 1, Db: 1,
  D: 2, 'D#': 3, Eb: 3,
  E: 4,
  F: 5, 'F#': 6, Gb: 6,
  G: 7, 'G#': 8, Ab: 8,
  A: 9, 'A#': 10, Bb: 10,
  B: 11,
};

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function noteToMidi(note) {
  if (typeof note === 'number') return note;
  const m = /^([A-G][#b]?)(-?\d)$/.exec(note);
  if (!m) return 60;
  return (parseInt(m[2], 10) + 1) * 12 + NOTE_INDEX[m[1]];
}

function noteToFreq(note) {
  return midiToFreq(noteToMidi(note));
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function sliderToGain(v) {
  const c = clamp(Number.isFinite(v) ? v : 0, 0, 1);
  // 聴感リニアな二乗カーブ（0は完全無音）
  return c <= 0.0001 ? 0 : c * c;
}

/**
 * 5曲のBGMデータ（16分音符 = 1ステップ、1小節 = 16ステップ）
 * 全小節に chords（和音3〜4声）+ bass + percussion/ostinato + melody/arp を配置
 * 高い金物（シンバル）はセクション転換の山場のみに限定（常時連打ゼロ）
 */
const BGM_TRACKS = {
  // 1. タイトル: 重厚な神話オーケストラ風（Dm・92 BPM・16小節）
  title: {
    bpm: 92,
    totalBars: 16,
    loopStartBar: 0,
    chords: [
      // 1-8: 神話の幕開け（Dm中心の威厳）
      ['D3', 'A3', 'D4', 'F4'],
      ['Bb2', 'F3', 'Bb3', 'D4'],
      ['C3', 'G3', 'C4', 'E4'],
      ['D3', 'A3', 'D4', 'F4'],
      ['Bb2', 'F3', 'Bb3', 'D4'],
      ['G2', 'D3', 'G3', 'Bb3'],
      ['A2', 'E3', 'A3', 'D4'],
      ['A2', 'E3', 'A3', 'C#4'],
      // 9-16: 決勝の覚醒（壮大な高揚）
      ['Bb2', 'F3', 'A3', 'D4'],
      ['C3', 'G3', 'C4', 'E4'],
      ['D3', 'A3', 'D4', 'F4'],
      ['F3', 'A3', 'C4', 'F4'],
      ['G2', 'D3', 'G3', 'Bb3'],
      ['A2', 'E3', 'A3', 'C4'],
      ['Bb2', 'F3', 'Bb3', 'D4'],
      ['A2', 'E3', 'A3', 'C#4'],
    ],
    bass: [
      'D2', 'Bb1', 'C2', 'D2',
      'Bb1', 'G1', 'A1', 'A1',
      'Bb1', 'C2', 'D2', 'F2',
      'G1', 'A1', 'Bb1', 'A1',
    ],
    // 各小節の主旋律: [step(0..15), note, durSteps, vel]
    melody: [
      [[0, 'D4', 6, 0.85], [6, 'F4', 2, 0.72], [8, 'A4', 6, 0.92], [14, 'G4', 2, 0.76]],
      [[0, 'F4', 8, 0.88], [8, 'D4', 4, 0.78], [12, 'F4', 4, 0.82]],
      [[0, 'E4', 6, 0.84], [6, 'G4', 2, 0.76], [8, 'C5', 6, 0.90], [14, 'Bb4', 2, 0.78]],
      [[0, 'A4', 10, 0.94], [10, 'G4', 3, 0.74], [13, 'F4', 3, 0.76]],
      [[0, 'D4', 4, 0.82], [4, 'F4', 4, 0.84], [8, 'Bb4', 6, 0.92], [14, 'A4', 2, 0.78]],
      [[0, 'G4', 6, 0.86], [6, 'A4', 2, 0.78], [8, 'Bb4', 4, 0.88], [12, 'G4', 4, 0.82]],
      [[0, 'A4', 8, 0.90], [8, 'G4', 4, 0.80], [12, 'F4', 4, 0.82]],
      [[0, 'E4', 8, 0.88], [8, 'A4', 4, 0.92], [12, 'G4', 2, 0.80], [14, 'E4', 2, 0.78]],
      // 9-16: 壮大なブラス主題（オクターブ上に飛翔）
      [[0, 'D5', 6, 0.96], [6, 'C5', 2, 0.82], [8, 'Bb4', 4, 0.90], [12, 'A4', 4, 0.86]],
      [[0, 'C5', 6, 0.94], [6, 'D5', 2, 0.84], [8, 'E5', 6, 1.00], [14, 'D5', 2, 0.84]],
      [[0, 'F5', 8, 1.00], [8, 'D5', 4, 0.88], [12, 'A4', 4, 0.84]],
      [[0, 'C5', 6, 0.92], [6, 'A4', 2, 0.80], [8, 'F4', 4, 0.84], [12, 'A4', 4, 0.86]],
      [[0, 'Bb4', 6, 0.92], [6, 'C5', 2, 0.82], [8, 'D5', 4, 0.95], [12, 'Bb4', 4, 0.86]],
      [[0, 'C5', 6, 0.90], [6, 'Bb4', 2, 0.80], [8, 'A4', 4, 0.88], [12, 'C5', 4, 0.90]],
      [[0, 'D5', 6, 0.96], [6, 'C5', 2, 0.84], [8, 'Bb4', 4, 0.90], [12, 'D5', 4, 0.94]],
      [[0, 'E5', 8, 0.98], [8, 'C#5', 4, 0.90], [12, 'A4', 4, 0.86]],
    ],
  },

  // 2. 育成: 前向きで熱い育成マーチ（G Major・122 BPM・16小節）
  training: {
    bpm: 122,
    totalBars: 16,
    loopStartBar: 0,
    chords: [
      // 1-8: 爽やかで希望に満ちた鍛錬マーチ
      ['G3', 'B3', 'D4', 'G4'],
      ['F#3', 'A3', 'D4', 'F#4'],
      ['E3', 'G3', 'B3', 'E4'],
      ['C3', 'G3', 'C4', 'E4'],
      ['G3', 'B3', 'D4', 'G4'],
      ['E3', 'G3', 'B3', 'D4'],
      ['A3', 'C4', 'E4', 'G4'],
      ['D3', 'F#3', 'A3', 'D4'],
      // 9-16: ぐっと熱く伸び上がるサビ
      ['C3', 'G3', 'B3', 'E4'],
      ['D3', 'A3', 'D4', 'F#4'],
      ['B2', 'F#3', 'B3', 'D4'],
      ['E3', 'G3', 'B3', 'E4'],
      ['A3', 'C4', 'E4', 'G4'],
      ['D3', 'A3', 'C4', 'F#4'],
      ['G3', 'B3', 'D4', 'G4'],
      ['D3', 'G3', 'A3', 'D4'],
    ],
    bass: [
      'G2', 'F#2', 'E2', 'C2',
      'G2', 'E2', 'A2', 'D2',
      'C2', 'D2', 'B1', 'E2',
      'A2', 'D2', 'G2', 'D2',
    ],
    melody: [
      [[0, 'D5', 3, 0.86], [3, 'B4', 1, 0.70], [4, 'G4', 2, 0.78], [6, 'A4', 2, 0.80], [8, 'B4', 4, 0.88], [12, 'D5', 4, 0.90]],
      [[0, 'A4', 4, 0.84], [4, 'F#4', 2, 0.76], [6, 'A4', 2, 0.82], [8, 'D5', 6, 0.92], [14, 'C5', 2, 0.78]],
      [[0, 'B4', 4, 0.86], [4, 'G4', 2, 0.76], [6, 'B4', 2, 0.82], [8, 'E5', 4, 0.92], [12, 'D5', 4, 0.84]],
      [[0, 'C5', 4, 0.88], [4, 'B4', 2, 0.78], [6, 'A4', 2, 0.80], [8, 'G4', 6, 0.86], [14, 'A4', 2, 0.78]],
      [[0, 'B4', 3, 0.86], [3, 'C5', 1, 0.76], [4, 'D5', 4, 0.90], [8, 'G5', 4, 0.96], [12, 'D5', 4, 0.86]],
      [[0, 'E5', 4, 0.90], [4, 'D5', 2, 0.80], [6, 'B4', 2, 0.82], [8, 'G4', 4, 0.84], [12, 'B4', 4, 0.86]],
      [[0, 'C5', 4, 0.88], [4, 'E5', 4, 0.94], [8, 'D5', 4, 0.88], [12, 'C5', 4, 0.84]],
      [[0, 'D5', 6, 0.92], [6, 'B4', 2, 0.80], [8, 'A4', 4, 0.86], [12, 'D5', 4, 0.90]],
      // 9-16: サビ（明るく前へ押し出す跳躍）
      [[0, 'E5', 4, 0.96], [4, 'G5', 2, 0.92], [6, 'E5', 2, 0.86], [8, 'C5', 4, 0.88], [12, 'E5', 4, 0.92]],
      [[0, 'F#5', 4, 0.98], [4, 'E5', 2, 0.88], [6, 'D5', 2, 0.86], [8, 'A4', 4, 0.86], [12, 'D5', 4, 0.92]],
      [[0, 'D5', 4, 0.92], [4, 'F#5', 2, 0.94], [6, 'D5', 2, 0.86], [8, 'B4', 4, 0.88], [12, 'D5', 4, 0.90]],
      [[0, 'E5', 4, 0.94], [4, 'D5', 2, 0.86], [6, 'B4', 2, 0.84], [8, 'G5', 6, 1.00], [14, 'E5', 2, 0.86]],
      [[0, 'E5', 3, 0.92], [3, 'D5', 1, 0.80], [4, 'C5', 4, 0.88], [8, 'E5', 4, 0.94], [12, 'G5', 4, 0.98]],
      [[0, 'F#5', 4, 0.98], [4, 'D5', 4, 0.90], [8, 'A5', 4, 1.00], [12, 'F#5', 4, 0.94]],
      [[0, 'G5', 8, 1.00], [8, 'D5', 4, 0.90], [12, 'B4', 4, 0.88]],
      [[0, 'A4', 4, 0.86], [4, 'B4', 4, 0.88], [8, 'C5', 4, 0.92], [12, 'D5', 4, 0.96]],
    ],
  },

  // 3. 通常バトル: 疾走感ある熱いバトル曲（Em・148 BPM・16小節）
  battle: {
    bpm: 148,
    totalBars: 16,
    loopStartBar: 0,
    chords: [
      ['E3', 'B3', 'E4', 'G4'],
      ['C3', 'G3', 'C4', 'E4'],
      ['D3', 'A3', 'D4', 'F#4'],
      ['B2', 'F#3', 'B3', 'D4'],
      ['C3', 'G3', 'C4', 'E4'],
      ['D3', 'A3', 'D4', 'F#4'],
      ['E3', 'B3', 'E4', 'G4'],
      ['B2', 'F#3', 'B3', 'D#4'],
      // 9-16: 燃えるサビ
      ['C3', 'G3', 'C4', 'E4'],
      ['D3', 'A3', 'D4', 'F#4'],
      ['G3', 'B3', 'D4', 'G4'],
      ['E3', 'B3', 'E4', 'G4'],
      ['A2', 'E3', 'A3', 'C4'],
      ['B2', 'F#3', 'B3', 'D#4'],
      ['C3', 'G3', 'C4', 'E4'],
      ['B2', 'F#3', 'B3', 'D#4'],
    ],
    bass: [
      'E2', 'C2', 'D2', 'B1',
      'C2', 'D2', 'E2', 'B1',
      'C2', 'D2', 'G2', 'E2',
      'A1', 'B1', 'C2', 'B1',
    ],
    melody: [
      [[0, 'E5', 4, 0.92], [4, 'G5', 2, 0.86], [6, 'F#5', 2, 0.84], [8, 'E5', 4, 0.90], [12, 'B4', 4, 0.84]],
      [[0, 'C5', 4, 0.88], [4, 'E5', 2, 0.84], [6, 'D5', 2, 0.82], [8, 'C5', 4, 0.86], [12, 'G4', 4, 0.80]],
      [[0, 'D5', 4, 0.90], [4, 'F#5', 2, 0.88], [6, 'E5', 2, 0.84], [8, 'D5', 4, 0.88], [12, 'A4', 4, 0.82]],
      [[0, 'B4', 6, 0.88], [6, 'D5', 2, 0.84], [8, 'F#5', 4, 0.92], [12, 'E5', 2, 0.84], [14, 'D5', 2, 0.82]],
      [[0, 'E5', 4, 0.92], [4, 'C5', 2, 0.82], [6, 'E5', 2, 0.86], [8, 'G5', 4, 0.96], [12, 'E5', 4, 0.88]],
      [[0, 'F#5', 4, 0.94], [4, 'D5', 2, 0.84], [6, 'F#5', 2, 0.88], [8, 'A5', 4, 0.98], [12, 'F#5', 4, 0.90]],
      [[0, 'G5', 4, 0.96], [4, 'F#5', 2, 0.88], [6, 'E5', 2, 0.88], [8, 'B4', 4, 0.86], [12, 'E5', 4, 0.90]],
      [[0, 'F#5', 6, 0.94], [6, 'D#5', 2, 0.86], [8, 'B4', 4, 0.88], [12, 'F#5', 4, 0.94]],
      // 9-16: サビ（頂点へ駆け上がるメロディ）
      [[0, 'G5', 6, 0.98], [6, 'F#5', 2, 0.88], [8, 'E5', 4, 0.92], [12, 'C5', 4, 0.88]],
      [[0, 'A5', 6, 1.00], [6, 'G5', 2, 0.90], [8, 'F#5', 4, 0.94], [12, 'D5', 4, 0.88]],
      [[0, 'B5', 4, 1.00], [4, 'A5', 2, 0.92], [6, 'G5', 2, 0.92], [8, 'D5', 4, 0.90], [12, 'G5', 4, 0.94]],
      [[0, 'G5', 4, 0.96], [4, 'F#5', 2, 0.88], [6, 'E5', 2, 0.88], [8, 'B5', 6, 1.00], [14, 'A5', 2, 0.90]],
      [[0, 'A5', 4, 0.96], [4, 'G5', 2, 0.88], [6, 'E5', 2, 0.86], [8, 'C5', 4, 0.88], [12, 'E5', 4, 0.92]],
      [[0, 'F#5', 4, 0.96], [4, 'G5', 2, 0.90], [6, 'A5', 2, 0.94], [8, 'B5', 4, 1.00], [12, 'F#5', 4, 0.92]],
      [[0, 'G5', 4, 0.96], [4, 'E5', 4, 0.90], [8, 'C5', 4, 0.88], [12, 'G5', 4, 0.96]],
      [[0, 'F#5', 6, 0.96], [6, 'E5', 2, 0.88], [8, 'D#5', 4, 0.94], [12, 'F#5', 4, 0.98]],
    ],
  },

  // 4. 応龍戦: 緊迫の重厚クワイア＆高速アルペジオ（C#m・158 BPM・16小節）
  boss: {
    bpm: 158,
    totalBars: 16,
    loopStartBar: 0,
    chords: [
      ['C#3', 'G#3', 'C#4', 'E4'],
      ['A2', 'E3', 'A3', 'C#4'],
      ['B2', 'F#3', 'B3', 'D#4'],
      ['G#2', 'D#3', 'G#3', 'C4'],
      ['C#3', 'G#3', 'C#4', 'E4'],
      ['F#2', 'C#3', 'F#3', 'A3'],
      ['A2', 'E3', 'A3', 'C#4'],
      ['G#2', 'D#3', 'G#3', 'C4'],
      // 9-16: 終極決戦
      ['A2', 'E3', 'A3', 'C#4'],
      ['B2', 'F#3', 'B3', 'D#4'],
      ['C#3', 'G#3', 'C#4', 'E4'],
      ['E3', 'G#3', 'B3', 'E4'],
      ['F#2', 'C#3', 'F#3', 'A3'],
      ['G#2', 'D#3', 'G#3', 'C4'],
      ['A2', 'E3', 'A3', 'C#4'],
      ['G#2', 'D#3', 'G#3', 'C4'],
    ],
    bass: [
      'C#2', 'A1', 'B1', 'G#1',
      'C#2', 'F#1', 'A1', 'G#1',
      'A1', 'B1', 'C#2', 'G#1',
      'F#1', 'G#1', 'A1', 'G#1',
    ],
    // クワイアの母音サイクル（A / O / U）
    choirVowels: ['a', 'o', 'a', 'u', 'a', 'o', 'u', 'a', 'a', 'a', 'o', 'a', 'u', 'a', 'o', 'a'],
    melody: [
      [[0, 'C#5', 4, 0.96], [4, 'E5', 2, 0.88], [6, 'D#5', 2, 0.88], [8, 'C#5', 4, 0.94], [12, 'G#4', 4, 0.88]],
      [[0, 'A4', 4, 0.92], [4, 'C#5', 2, 0.88], [6, 'B4', 2, 0.86], [8, 'A4', 4, 0.90], [12, 'E5', 4, 0.96]],
      [[0, 'D#5', 4, 0.94], [4, 'F#5', 2, 0.92], [6, 'E5', 2, 0.88], [8, 'D#5', 4, 0.92], [12, 'B4', 4, 0.88]],
      [[0, 'C5', 6, 0.96], [6, 'D#5', 2, 0.90], [8, 'G#5', 4, 1.00], [12, 'F#5', 2, 0.90], [14, 'D#5', 2, 0.88]],
      [[0, 'E5', 4, 0.96], [4, 'G#5', 2, 0.94], [6, 'F#5', 2, 0.90], [8, 'E5', 4, 0.94], [12, 'C#5', 4, 0.90]],
      [[0, 'F#5', 4, 0.96], [4, 'A5', 2, 0.96], [6, 'G#5', 2, 0.92], [8, 'F#5', 4, 0.94], [12, 'C#5', 4, 0.90]],
      [[0, 'E5', 6, 0.96], [6, 'C#5', 2, 0.88], [8, 'A5', 4, 1.00], [12, 'E5', 4, 0.92]],
      [[0, 'G#5', 6, 1.00], [6, 'F#5', 2, 0.92], [8, 'D#5', 4, 0.94], [12, 'C5', 4, 0.94]],
      // 9-16: 決勝の極限サビ
      [[0, 'A5', 6, 1.00], [6, 'G#5', 2, 0.92], [8, 'E5', 4, 0.94], [12, 'C#5', 4, 0.92]],
      [[0, 'B5', 6, 1.00], [6, 'A5', 2, 0.94], [8, 'F#5', 4, 0.96], [12, 'D#5', 4, 0.92]],
      [[0, 'G#5', 4, 0.98], [4, 'A5', 2, 0.94], [6, 'B5', 2, 0.96], [8, 'C#6', 6, 1.00], [14, 'B5', 2, 0.94]],
      [[0, 'B5', 4, 0.98], [4, 'G#5', 4, 0.94], [8, 'E5', 4, 0.92], [12, 'G#5', 4, 0.96]],
      [[0, 'A5', 4, 0.98], [4, 'F#5', 2, 0.92], [6, 'A5', 2, 0.96], [8, 'C#6', 4, 1.00], [12, 'A5', 4, 0.94]],
      [[0, 'G#5', 4, 0.98], [4, 'F#5', 2, 0.92], [6, 'D#5', 2, 0.90], [8, 'C6', 4, 1.00], [12, 'G#5', 4, 0.96]],
      [[0, 'A5', 4, 0.98], [4, 'E5', 4, 0.92], [8, 'C#5', 4, 0.92], [12, 'A5', 4, 0.98]],
      [[0, 'G#5', 6, 1.00], [6, 'F#5', 2, 0.92], [8, 'D#5', 4, 0.94], [12, 'G#5', 4, 1.00]],
    ],
  },

  // 5. 勝利: 祝福のファンファーレ（2小節）＋ 華やかな凱旋ループ（8小節）計10小節（F Major・126 BPM）
  victory: {
    bpm: 126,
    totalBars: 10,
    loopStartBar: 2,
    chords: [
      // 0-1: ファンファーレ導入
      ['F3', 'A3', 'C4', 'F4'],
      ['C3', 'G3', 'Bb3', 'E4'],
      // 2-9: 祝福の凱旋ループ
      ['F3', 'A3', 'C4', 'F4'],
      ['E3', 'G3', 'C4', 'E4'],
      ['D3', 'A3', 'D4', 'F4'],
      ['Bb2', 'F3', 'Bb3', 'D4'],
      ['G2', 'D3', 'G3', 'Bb3'],
      ['C3', 'G3', 'Bb3', 'E4'],
      ['F3', 'A3', 'C4', 'F4'],
      ['C3', 'G3', 'C4', 'E4'],
    ],
    bass: [
      'F2', 'C2',
      'F2', 'E2', 'D2', 'Bb1',
      'G1', 'C2', 'F2', 'C2',
    ],
    melody: [
      // ファンファーレ！
      [[0, 'C5', 2, 0.92], [2, 'F5', 2, 0.96], [4, 'A5', 4, 1.00], [8, 'G5', 2, 0.90], [10, 'A5', 2, 0.94], [12, 'Bb5', 4, 1.00]],
      [[0, 'A5', 4, 0.96], [4, 'G5', 4, 0.92], [8, 'C6', 8, 1.00]],
      // 凱旋ループ
      [[0, 'A5', 6, 0.96], [6, 'G5', 2, 0.86], [8, 'F5', 4, 0.92], [12, 'C5', 4, 0.88]],
      [[0, 'G5', 6, 0.94], [6, 'F5', 2, 0.86], [8, 'E5', 4, 0.90], [12, 'C5', 4, 0.86]],
      [[0, 'F5', 4, 0.92], [4, 'A5', 4, 0.96], [8, 'G5', 4, 0.92], [12, 'F5', 4, 0.88]],
      [[0, 'D5', 6, 0.92], [6, 'F5', 2, 0.88], [8, 'Bb5', 6, 0.98], [14, 'A5', 2, 0.88]],
      [[0, 'G5', 4, 0.92], [4, 'A5', 2, 0.88], [6, 'Bb5', 2, 0.92], [8, 'D5', 4, 0.88], [12, 'G5', 4, 0.92]],
      [[0, 'E5', 4, 0.90], [4, 'G5', 4, 0.94], [8, 'C6', 6, 1.00], [14, 'Bb5', 2, 0.90]],
      [[0, 'A5', 8, 0.98], [8, 'F5', 4, 0.92], [12, 'A5', 4, 0.94]],
      [[0, 'G5', 4, 0.92], [4, 'A5', 4, 0.94], [8, 'Bb5', 4, 0.96], [12, 'C6', 4, 1.00]],
    ],
  },
};

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.unlocked = false;
    this.muted = false;
    this.bgmVolume = 0.55;
    this.sfxVolume = 0.80;
    this.currentBgm = 'none';
    this._pendingBgm = null;

    // オーディオバス
    this.masterMuteGain = null;
    this.masterCompressor = null;
    this.masterWarmth = null;
    this.bgmBus = null;
    this.bgmDuckBus = null;
    this.sfxBus = null;
    this.reverbConvolver = null;
    this.reverbSend = null;
    this.delayLeft = null;
    this.delayRight = null;
    this.delaySend = null;

    // 共有波形・バッファ
    this._noiseWhite = null;
    this._noisePink = null;
    this._noiseBrown = null;
    this._waves = {};
    this._driveCurveSoft = null;
    this._driveCurveHard = null;

    // スケジューラ状態
    this._bgmTimer = null;
    this._activeTrackGain = null;
    this._activeTrackName = 'none';
    this._schedBar = 0;
    this._schedStep = 0;
    this._schedLoopCount = 0;
    this._nextStepTime = 0;
    this._lookaheadMs = 25;
    this._scheduleAheadSec = 0.14;

    // ボイス数管理＆連打抑止
    this._activeBgmVoices = 0;
    this._activeSfxVoices = 0;
    this._maxBgmVoices = 30;
    this._maxSfxVoices = 26;
    this._lastSfxPlayedAt = new Map();

    // バックグラウンド監視
    this._visibilityHandler = null;
    this._wasRunningBeforeHide = false;
    this._setupVisibilityHook();
  }

  // =========================================================================
  // 公開契約API
  // =========================================================================

  unlock() {
    try {
      this._ensureContext();
      if (!this.ctx) return false;
      if (this.ctx.state === 'suspended') {
        const p = this.ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
      // iOS/Safari向け無音ワンショット解除
      if (!this.unlocked) {
        const buf = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.connect(this.ctx.destination);
        src.start(0);
        this.unlocked = true;
      }
      if (this._pendingBgm && this._pendingBgm !== 'none') {
        const next = this._pendingBgm;
        this._pendingBgm = null;
        this._startTrackInternal(next);
      }
      return true;
    } catch {
      return false;
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    this._applyBusGains();
  }

  setVolumes({ bgm, sfx } = {}) {
    if (typeof bgm === 'number' && Number.isFinite(bgm)) {
      this.bgmVolume = clamp(bgm, 0, 1);
    }
    if (typeof sfx === 'number' && Number.isFinite(sfx)) {
      this.sfxVolume = clamp(sfx, 0, 1);
    }
    this._applyBusGains();
  }

  getState() {
    return {
      muted: this.muted,
      bgmVolume: this.bgmVolume,
      sfxVolume: this.sfxVolume,
      currentBgm: this.currentBgm,
    };
  }

  playBgm(trackName) {
    const normalized = trackName || 'none';
    if (normalized === 'none' || !BGM_TRACKS[normalized]) {
      this.stopBgm();
      return;
    }
    if (this.currentBgm === normalized && this._bgmTimer) {
      return; // 同じ曲なら途切れさせず継続
    }
    this.currentBgm = normalized;
    if (!this.ctx) {
      this._pendingBgm = normalized;
      return;
    }
    if (this.ctx.state === 'suspended') {
      this._pendingBgm = normalized;
      const p = this.ctx.resume();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (this._pendingBgm === normalized) {
            this._pendingBgm = null;
            this._startTrackInternal(normalized);
          }
        }).catch(() => {});
      }
      return;
    }
    this._pendingBgm = null;
    this._startTrackInternal(normalized);
  }

  stopBgm() {
    this.currentBgm = 'none';
    this._pendingBgm = null;
    this._stopScheduler(0.28);
  }

  playSfx(sfxName, options = {}) {
    if (this.muted || this.sfxVolume <= 0.0001) return;
    if (!this.ctx) {
      // unlock前でもユーザー操作起点なら起動を試みる
      this.unlock();
      if (!this.ctx) return;
    }
    if (this.ctx.state === 'suspended') {
      const p = this.ctx.resume();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }

    const name = this._resolveSfxName(sfxName, options);
    const now = this.ctx.currentTime;

    // 同一SEの極端な連続スタック抑止（UI系25ms、その他40ms）
    const minInterval = name.startsWith('ui_') ? 0.025 : 0.04;
    const prev = this._lastSfxPlayedAt.get(name) || -999;
    if (now - prev < minInterval) return;
    this._lastSfxPlayedAt.set(name, now);

    // ランダム微小ピッチ＆音量バリエーション（マシンガン感防止）
    const basePitch = typeof options.pitch === 'number' ? options.pitch : 1.0;
    const pitchJitter = name.startsWith('ui_') ? 0.015 : 0.045;
    const pitch = basePitch * (1 + (Math.random() * 2 - 1) * pitchJitter);
    const vol = clamp(typeof options.volume === 'number' ? options.volume : 1.0, 0.05, 1.8) * (0.94 + Math.random() * 0.12);
    const pan = clamp(typeof options.pan === 'number' ? options.pan : 0, -0.85, 0.85);

    const fn = this._sfxHandlers()[name];
    if (fn) {
      fn.call(this, now, { pitch, vol, pan });
    }
  }

  // =========================================================================
  // AudioContext・マスターバス・空間系（Convolver / Stereo Delay）構築
  // =========================================================================

  _ensureContext() {
    if (this.ctx) return;
    const AudioCtx = (typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext))
      || (typeof globalThis !== 'undefined' && (globalThis.AudioContext || globalThis.webkitAudioContext));
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();

    // 1. マスターミュートバス
    this.masterMuteGain = this.ctx.createGain();
    this.masterMuteGain.gain.value = this.muted ? 0 : 1;
    this.masterMuteGain.connect(this.ctx.destination);

    // 2. マスタートーン補正（タブレット内蔵スピーカーでも迫力を保つ軽いローシェル＆明瞭度）
    this.masterWarmth = this.ctx.createBiquadFilter();
    this.masterWarmth.type = 'highshelf';
    this.masterWarmth.frequency.value = 6500;
    this.masterWarmth.gain.value = 1.8;

    // 3. マスターダイナミクスコンプレッサー（音割れ防止＆一体感）
    this.masterCompressor = this.ctx.createDynamicsCompressor();
    this.masterCompressor.threshold.value = -14;
    this.masterCompressor.knee.value = 16;
    this.masterCompressor.ratio.value = 5.5;
    this.masterCompressor.attack.value = 0.004;
    this.masterCompressor.release.value = 0.16;
    this.masterCompressor.connect(this.masterWarmth);
    this.masterWarmth.connect(this.masterMuteGain);

    // 4. BGMダッキング段（スライダー値を壊さずに大技・咆哮時にBGMを沈める）
    this.bgmDuckBus = this.ctx.createGain();
    this.bgmDuckBus.gain.value = 1.0;
    this.bgmDuckBus.connect(this.masterCompressor);

    // 5. BGMサブバス（SEがクリアに乗るヘッドルーム確保: * 0.62）
    this.bgmBus = this.ctx.createGain();
    this.bgmBus.gain.value = sliderToGain(this.bgmVolume) * 0.62;
    this.bgmBus.connect(this.bgmDuckBus);

    // 6. SEサブバス
    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = sliderToGain(this.sfxVolume) * 0.92;
    this.sfxBus.connect(this.masterCompressor);

    // 7. 闘技場石造りアリーナ残響（プロシージャルステレオIR）
    this._buildColosseumReverb();

    // 8. ステレオピンポンディレイ（広がりと奥行き）
    this._buildStereoDelay();

    // 9. 共有ノイズバッファ・ウェーブシェイパー・カスタムPeriodicWave生成
    this._buildSharedBuffers();
    this._buildCustomWaves();
  }

  _buildColosseumReverb() {
    const ctx = this.ctx;
    const sr = ctx.sampleRate;
    const length = Math.floor(sr * 1.45);
    const ir = ctx.createBuffer(2, length, sr);

    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const t = i / sr;
        // 初期反射（18ms, 34ms, 58ms）＋ 指数減衰する石造りのテール
        let sample = (Math.random() * 2 - 1) * Math.exp(-t * 3.15);
        // 高域を時間とともに柔らかく落とす簡易1次LPF
        lp = lp * 0.62 + sample * 0.38;
        sample = lp;
        if (i === Math.floor(sr * (0.018 + ch * 0.004))) sample += 0.55;
        if (i === Math.floor(sr * (0.036 + ch * 0.006))) sample += 0.38;
        if (i === Math.floor(sr * (0.062 - ch * 0.005))) sample += 0.25;
        data[i] = sample * 0.55;
      }
    }

    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.30;

    const revFilter = ctx.createBiquadFilter();
    revFilter.type = 'lowpass';
    revFilter.frequency.value = 3800;

    this.reverbConvolver = ctx.createConvolver();
    this.reverbConvolver.buffer = ir;

    this.reverbSend.connect(revFilter);
    revFilter.connect(this.reverbConvolver);
    this.reverbConvolver.connect(this.masterCompressor);
  }

  _buildStereoDelay() {
    const ctx = this.ctx;
    this.delaySend = ctx.createGain();
    this.delaySend.gain.value = 0.20;

    this.delayLeft = ctx.createDelay(1.0);
    this.delayRight = ctx.createDelay(1.0);
    this.delayLeft.delayTime.value = 0.24;
    this.delayRight.delayTime.value = 0.36;

    const fbLeft = ctx.createGain();
    const fbRight = ctx.createGain();
    fbLeft.gain.value = 0.24;
    fbRight.gain.value = 0.24;

    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = 2400;

    const merger = ctx.createChannelMerger(2);

    this.delaySend.connect(lpf);
    lpf.connect(this.delayLeft);
    lpf.connect(this.delayRight);

    // クロスフィードバックでステレオピンポン感
    this.delayLeft.connect(fbLeft);
    fbLeft.connect(this.delayRight);
    this.delayRight.connect(fbRight);
    fbRight.connect(this.delayLeft);

    this.delayLeft.connect(merger, 0, 0);
    this.delayRight.connect(merger, 0, 1);
    merger.connect(this.masterCompressor);
  }

  _buildSharedBuffers() {
    const ctx = this.ctx;
    const sr = ctx.sampleRate;
    const len = sr * 2; // 2秒分

    // ホワイトノイズ
    const white = ctx.createBuffer(1, len, sr);
    const wd = white.getChannelData(0);
    for (let i = 0; i < len; i++) wd[i] = Math.random() * 2 - 1;
    this._noiseWhite = white;

    // ピンクノイズ（炎・風・水流に自然）
    const pink = ctx.createBuffer(1, len, sr);
    const pd = pink.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      pd[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
    this._noisePink = pink;

    // ブラウンノイズ（轟音・地鳴り・咆哮・雷鳴の低域）
    const brown = ctx.createBuffer(1, len, sr);
    const bd = brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      bd[i] = clamp(last * 3.5, -1, 1);
    }
    this._noiseBrown = brown;

    // ウェーブシェイパー曲線（温かい倍音 / 荒々しいドライブ）
    this._driveCurveSoft = this._makeDistortionCurve(14);
    this._driveCurveHard = this._makeDistortionCurve(48);
  }

  _makeDistortionCurve(amount) {
    const n = 1024;
    const curve = new Float32Array(n);
    const k = amount;
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
    }
    return curve;
  }

  _buildCustomWaves() {
    const ctx = this.ctx;
    if (typeof ctx.createPeriodicWave !== 'function') return;

    // 1. 神話ブラス（偶数＋奇数倍音が豊か、高次が自然に丸い）
    const brassImag = new Float32Array([0, 1.0, 0.78, 0.62, 0.48, 0.36, 0.25, 0.18, 0.12, 0.08, 0.05]);
    this._waves.brass = ctx.createPeriodicWave(new Float32Array(brassImag.length), brassImag);

    // 2. シンフォニック弦（滑らかな弓の倍音構成）
    const strImag = new Float32Array([0, 1.0, 0.55, 0.42, 0.28, 0.22, 0.15, 0.11, 0.08, 0.05, 0.03, 0.02]);
    this._waves.strings = ctx.createPeriodicWave(new Float32Array(strImag.length), strImag);

    // 3. 荘厳クワイア声帯原音（フォルマント通過前提の偶数倍音強調）
    const choirImag = new Float32Array([0, 1.0, 0.85, 0.70, 0.58, 0.44, 0.35, 0.24, 0.16, 0.10, 0.07, 0.04, 0.02]);
    this._waves.choir = ctx.createPeriodicWave(new Float32Array(choirImag.length), choirImag);

    // 4. ヒーローバトルリード（倍音の芯が強く抜けが良い）
    const leadImag = new Float32Array([0, 1.0, 0.64, 0.72, 0.38, 0.45, 0.24, 0.20, 0.14, 0.09, 0.06]);
    this._waves.lead = ctx.createPeriodicWave(new Float32Array(leadImag.length), leadImag);

    // 5. ハープ／撥弦アルペジオ
    const harpImag = new Float32Array([0, 1.0, 0.42, 0.28, 0.14, 0.09, 0.05, 0.03]);
    this._waves.harp = ctx.createPeriodicWave(new Float32Array(harpImag.length), harpImag);
  }

  _applyBusGains() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const ramp = 0.025;
    if (this.masterMuteGain) {
      this.masterMuteGain.gain.cancelScheduledValues(t);
      this.masterMuteGain.gain.setTargetAtTime(this.muted ? 0 : 1, t, ramp);
    }
    if (this.bgmBus) {
      this.bgmBus.gain.cancelScheduledValues(t);
      this.bgmBus.gain.setTargetAtTime(sliderToGain(this.bgmVolume) * 0.62, t, ramp);
    }
    if (this.sfxBus) {
      this.sfxBus.gain.cancelScheduledValues(t);
      this.sfxBus.gain.setTargetAtTime(sliderToGain(this.sfxVolume) * 0.92, t, ramp);
    }
  }

  _duckBgm(depth = 0.48, holdSec = 0.18, releaseSec = 0.42) {
    if (!this.ctx || !this.bgmDuckBus) return;
    const t = this.ctx.currentTime;
    const g = this.bgmDuckBus.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(clamp(depth, 0.2, 1.0), t + 0.025);
    g.setValueAtTime(clamp(depth, 0.2, 1.0), t + 0.025 + holdSec);
    g.linearRampToValueAtTime(1.0, t + 0.025 + holdSec + releaseSec);
  }

  _setupVisibilityHook() {
    if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
    this._visibilityHandler = () => {
      if (!this.ctx) return;
      if (document.hidden) {
        this._wasRunningBeforeHide = this.ctx.state === 'running';
        if (this._wasRunningBeforeHide && typeof this.ctx.suspend === 'function') {
          this.ctx.suspend().catch(() => {});
        }
      } else if (this._wasRunningBeforeHide) {
        this._wasRunningBeforeHide = false;
        this.ctx.resume().catch(() => {});
        if (this._bgmTimer) {
          this._nextStepTime = this.ctx.currentTime + 0.06;
        }
      }
    };
    document.addEventListener('visibilitychange', this._visibilityHandler);
  }

  // =========================================================================
  // BGM スケジューラ＆シームレスループ
  // =========================================================================

  _startTrackInternal(trackName) {
    const track = BGM_TRACKS[trackName];
    if (!track || !this.ctx) return;

    // 既存トラックを優雅にフェードアウト
    this._stopScheduler(0.32);

    const now = this.ctx.currentTime;
    const trackGain = this.ctx.createGain();
    trackGain.gain.setValueAtTime(0.0001, now);
    trackGain.gain.linearRampToValueAtTime(1.0, now + 0.16);
    trackGain.connect(this.bgmBus);

    this._activeTrackGain = trackGain;
    this._activeTrackName = trackName;
    this._schedBar = 0;
    this._schedStep = 0;
    this._schedLoopCount = 0;
    this._nextStepTime = now + 0.05;

    this._bgmTimer = setInterval(() => this._schedulerTick(), this._lookaheadMs);
    this._schedulerTick();
  }

  _stopScheduler(fadeSec = 0.25) {
    if (this._bgmTimer) {
      clearInterval(this._bgmTimer);
      this._bgmTimer = null;
    }
    if (this._activeTrackGain && this.ctx) {
      const oldGain = this._activeTrackGain;
      this._activeTrackGain = null;
      const t = this.ctx.currentTime;
      try {
        oldGain.gain.cancelScheduledValues(t);
        oldGain.gain.setValueAtTime(Math.max(oldGain.gain.value, 0.0001), t);
        oldGain.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(fadeSec, 0.05));
        setTimeout(() => {
          try { oldGain.disconnect(); } catch {}
        }, Math.ceil((fadeSec + 0.12) * 1000));
      } catch {}
    }
    this._activeTrackName = 'none';
  }

  _schedulerTick() {
    if (!this.ctx || !this._activeTrackGain || this._activeTrackName === 'none') return;
    if (this.ctx.state !== 'running') return;

    const track = BGM_TRACKS[this._activeTrackName];
    if (!track) return;

    const stepDur = 60 / track.bpm / 4; // 16分音符1ステップ秒数
    const now = this.ctx.currentTime;

    // タブ復帰などで時間が大きく飛んだら安全に追従
    if (this._nextStepTime < now - 0.5) {
      this._nextStepTime = now + 0.04;
    }

    while (this._nextStepTime < now + this._scheduleAheadSec) {
      this._scheduleStep(this._activeTrackName, track, this._schedBar, this._schedStep, this._schedLoopCount, this._nextStepTime, stepDur);

      this._nextStepTime += stepDur;
      this._schedStep += 1;
      if (this._schedStep >= 16) {
        this._schedStep = 0;
        this._schedBar += 1;
        if (this._schedBar >= track.totalBars) {
          this._schedBar = track.loopStartBar || 0;
          this._schedLoopCount += 1;
        }
      }
    }
  }

  _scheduleStep(trackName, track, bar, step, loopCount, time, stepDur) {
    const dest = this._activeTrackGain;
    if (!dest) return;

    const chord = track.chords[bar];
    const bassNote = track.bass[bar];
    const melBar = track.melody[bar] || [];

    if (trackName === 'title') {
      this._arrangeTitleStep(dest, chord, bassNote, melBar, bar, step, loopCount, time, stepDur);
    } else if (trackName === 'training') {
      this._arrangeTrainingStep(dest, chord, bassNote, melBar, bar, step, loopCount, time, stepDur);
    } else if (trackName === 'battle') {
      this._arrangeBattleStep(dest, chord, bassNote, melBar, bar, step, loopCount, time, stepDur);
    } else if (trackName === 'boss') {
      this._arrangeBossStep(dest, track, chord, bassNote, melBar, bar, step, loopCount, time, stepDur);
    } else if (trackName === 'victory') {
      this._arrangeVictoryStep(dest, chord, bassNote, melBar, bar, step, loopCount, time, stepDur);
    }
  }

  // --- 曲1: タイトル（重厚な神話オーケストラ風ブラス＆ティンパニ） ---
  _arrangeTitleStep(dest, chord, bassNote, melBar, bar, step, loopCount, t, sd) {
    const isChorus = bar >= 8;

    // 1. 和音パッド（小節頭で4声ストリングス＋ホルンの厚い和音）
    if (step === 0) {
      this._playBgmChordPad(dest, chord, t, sd * 15.8, isChorus ? 0.24 : 0.19, 'strings', isChorus ? 2100 : 1450);
      this._playBgmBass(dest, bassNote, t, sd * 15.5, isChorus ? 0.36 : 0.30, 'orchestral');
    }
    if (step === 8 && isChorus) {
      this._playBgmBass(dest, bassNote, t, sd * 7.5, 0.28, 'orchestral');
    }

    // 2. 神話ハープ分散和音（8分音符で絶えず流れる神秘の装飾）
    if (step % 2 === 0) {
      const idx = (step / 2) % chord.length;
      const harpMidi = noteToMidi(chord[idx]) + (step >= 8 ? 12 : 0);
      this._playBgmHarp(dest, midiToFreq(harpMidi), t, sd * 3.8, 0.11, (idx % 2 === 0 ? -0.35 : 0.35));
    }

    // 3. ティンパニ＆大太鼓（重厚な神話ビート・金物連打なし）
    if (step === 0) {
      this._playBgmTimpani(dest, noteToFreq(bassNote), t, isChorus ? 0.42 : 0.32);
    }
    if (step === 6 || step === 10) {
      this._playBgmTimpani(dest, noteToFreq(bassNote) * 1.5, t, 0.18);
    }
    if (step === 12 && (bar % 2 === 1 || isChorus)) {
      this._playBgmTimpani(dest, noteToFreq(bassNote), t, 0.28);
    }
    // 7小節目・15小節目末にティンパニロールで次セクションへ劇的に橋渡し
    if ((bar === 7 || bar === 15) && step >= 12) {
      this._playBgmTimpani(dest, noteToFreq(bassNote), t, 0.18 + (step - 12) * 0.06);
    }
    // 頂点のシンバルは9小節頭と1周目以降の0小節頭のみ
    if (step === 0 && (bar === 8 || (bar === 0 && loopCount > 0))) {
      this._playBgmCymbalSwell(dest, t, 1.35, 0.14);
    }

    // 4. 荘厳ブラス主旋律（2周目以降は高域ストリングスユニゾンを重ねて厚みUP）
    for (const [s, note, dur, vel] of melBar) {
      if (s === step) {
        const freq = noteToFreq(note);
        this._playBgmBrass(dest, freq, t, sd * dur * 0.96, vel * (isChorus ? 0.28 : 0.23), 0.08);
        if (isChorus || loopCount % 2 === 1) {
          this._playBgmStringsNote(dest, freq * 2, t, sd * dur * 0.98, vel * 0.09, -0.2);
        }
      }
    }
  }

  // --- 曲2: 育成（前向きで熱い育成マーチ・G Major） ---
  _arrangeTrainingStep(dest, chord, bassNote, melBar, bar, step, loopCount, t, sd) {
    const isChorus = bar >= 8;

    // 1. 明るい和音バッキング（跳ねるマーチリズム：0拍・2拍・3拍半で前進感）
    if (step === 0) {
      this._playBgmChordPad(dest, chord, t, sd * 7.5, 0.16, 'strings', 2600);
    }
    if (step === 0 || step === 4 || step === 8 || step === 12) {
      const stabVel = step === 0 ? 0.15 : 0.11;
      this._playBgmStabChord(dest, chord, t, sd * 2.2, stabVel, isChorus ? 3200 : 2400);
    }

    // 2. 軽快に動くベース（1拍目ルート・3拍目5度・4拍目裏経過音）
    const rootMidi = noteToMidi(bassNote);
    if (step === 0) this._playBgmBass(dest, rootMidi, t, sd * 3.6, 0.30, 'punch');
    if (step === 6) this._playBgmBass(dest, rootMidi + 7, t, sd * 1.8, 0.20, 'punch');
    if (step === 8) this._playBgmBass(dest, rootMidi + 12, t, sd * 3.4, 0.24, 'punch');
    if (step === 12) this._playBgmBass(dest, rootMidi + 7, t, sd * 3.2, 0.25, 'punch');

    // 3. マリンバ／ハープのきらめく対旋律（前向きな明るさを演出）
    if (step === 2 || step === 6 || step === 10 || step === 14) {
      const note = chord[(step / 2) % chord.length];
      this._playBgmHarp(dest, noteToFreq(note) * 2, t, sd * 2.4, isChorus ? 0.14 : 0.10, step % 4 === 2 ? -0.4 : 0.4);
    }

    // 4. マーチングドラム（キック＋小気味よいスネア＆タム。タンバリン・ハイハット常時連打なし！）
    if (step === 0 || step === 8 || (isChorus && step === 10)) {
      this._playBgmKick(dest, t, 0.34);
    }
    if (step === 4 || step === 12) {
      this._playBgmSnare(dest, t, 0.22, false);
    }
    // マーチらしい小太鼓ゴースト＆フィル（7/15小節目）
    if (step === 14 || (isChorus && step === 6)) {
      this._playBgmTom(dest, 195, t, 0.14);
    }
    if ((bar === 7 || bar === 15) && (step === 12 || step === 13 || step === 14 || step === 15)) {
      this._playBgmSnare(dest, t, 0.14 + (step - 12) * 0.04, true);
    }
    if (step === 0 && (bar === 8 || (bar === 0 && loopCount > 0))) {
      this._playBgmCymbalSwell(dest, t, 0.9, 0.11);
    }

    // 5. 熱く歌うホルン＆リード主旋律
    for (const [s, note, dur, vel] of melBar) {
      if (s === step) {
        const freq = noteToFreq(note);
        this._playBgmBrass(dest, freq, t, sd * dur * 0.92, vel * (isChorus ? 0.26 : 0.22), -0.08);
        if (isChorus) {
          this._playBgmHeroLead(dest, freq, t, sd * dur * 0.90, vel * 0.13, 0.14);
        }
      }
    }
  }

  // --- 曲3: バトル（疾走感あるドラム＆ベース＆ストリングス＆リード） ---
  _arrangeBattleStep(dest, chord, bassNote, melBar, bar, step, loopCount, t, sd) {
    const isChorus = bar >= 8;
    const rootMidi = noteToMidi(bassNote);

    // 1. 疾走する8分ドライブベース（サブ＋中域エッジでタブレットでも抜ける）
    if (step % 2 === 0) {
      const oct = (step === 2 || step === 6 || step === 10 || step === 14) ? 12 : 0;
      const accent = step % 4 === 0 ? 0.34 : 0.22;
      this._playBgmBass(dest, rootMidi + oct, t, sd * 1.85, accent, 'drive');
    }

    // 2. チェロ／ビオラの16分・8分スピッカート刻み（タンバリンの代わりに弦で疾走感を出す！）
    if (step % 2 === 0 || (isChorus && (step === 3 || step === 11))) {
      const idx = (step + bar) % chord.length;
      const spiccFreq = noteToFreq(chord[idx]);
      this._playBgmSpiccato(dest, spiccFreq, t, sd * 1.3, isChorus ? 0.14 : 0.11, (step % 4 === 0 ? -0.32 : 0.32));
    }

    // 3. 厚いブラス＆ストリングス和音（小節頭と3拍目に支え）
    if (step === 0) {
      this._playBgmChordPad(dest, chord, t, sd * 15.4, isChorus ? 0.20 : 0.15, 'strings', isChorus ? 2800 : 1900);
      if (isChorus) {
        this._playBgmStabChord(dest, chord, t, sd * 3.5, 0.18, 3000);
      }
    }

    // 4. 熱いバトルドラム（キック＋スネア＋タムの駆け抜け。常時ハイハット/タンバリンゼロ！）
    if (step === 0 || step === 6 || step === 8 || (isChorus && step === 14)) {
      this._playBgmKick(dest, t, 0.44);
    }
    if (step === 4 || step === 12) {
      this._playBgmSnare(dest, t, 0.30, false);
    }
    // タムによる中低域の疾走フィル（4小節ごと・サビ前）
    if (bar % 4 === 3 && (step === 10 || step === 12 || step === 14 || step === 15)) {
      const tomPitch = [220, 175, 140, 110][step === 10 ? 0 : step === 12 ? 1 : step === 14 ? 2 : 3];
      this._playBgmTom(dest, tomPitch, t, 0.26);
    }
    // クラッシュシンバルはサビ頭（bar 8）と周回頭（bar 0）の山場のみ
    if (step === 0 && (bar === 8 || bar === 0)) {
      this._playBgmCymbalSwell(dest, t, 1.15, 0.15);
    }

    // 5. 燃えるヒーローリード＋ブラスユニゾン
    for (const [s, note, dur, vel] of melBar) {
      if (s === step) {
        const freq = noteToFreq(note);
        this._playBgmHeroLead(dest, freq, t, sd * dur * 0.94, vel * (isChorus ? 0.24 : 0.20), 0.10);
        if (isChorus || loopCount % 2 === 1) {
          this._playBgmBrass(dest, freq * 0.5, t, sd * dur * 0.92, vel * 0.17, -0.18);
        }
      }
    }
  }

  // --- 曲4: 応龍戦（重厚クワイア＆高速アルペジオ・C#m・158 BPM） ---
  _arrangeBossStep(dest, track, chord, bassNote, melBar, bar, step, loopCount, t, sd) {
    const isChorus = bar >= 8;
    const rootMidi = noteToMidi(bassNote);
    const vowel = track.choirVowels[bar] || 'a';

    // 1. 荘厳フォルマント・クワイア（3声重厚ハーモニー）
    if (step === 0) {
      this._playBgmChoirChord(dest, chord, vowel, t, sd * 15.6, isChorus ? 0.27 : 0.22);
    }

    // 2. 高速16分アルペジオ（緊迫感の核心：低→高→中→高の劇的パターン）
    const arpPattern = [0, 1, 2, 3, 2, 1, 3, 2, 0, 2, 3, 1, 2, 3, 2, 1];
    const arpIdx = arpPattern[step] % chord.length;
    const arpMidi = noteToMidi(chord[arpIdx]) + (step >= 8 ? 12 : 0);
    const arpPan = Math.sin(step * 0.8) * 0.55;
    this._playBgmBossArp(dest, midiToFreq(arpMidi), t, sd * 1.45, isChorus ? 0.14 : 0.11, arpPan);

    // 3. 轟くボスベース＆パワーブラススタブ
    if (step % 2 === 0) {
      const oct = step % 4 === 2 ? 12 : 0;
      this._playBgmBass(dest, rootMidi + oct, t, sd * 1.8, step % 4 === 0 ? 0.36 : 0.24, 'drive');
    }
    if (step === 0 || (isChorus && step === 6) || step === 12) {
      this._playBgmStabChord(dest, chord, t, sd * 2.5, isChorus ? 0.20 : 0.15, 2900);
    }

    // 4. 圧倒的重厚ドラム＆ティンパニ（ダブルキック＋大太鼓＋タム連打・金物常時連打ゼロ）
    if (step === 0 || step === 2 || step === 8 || step === 10 || (isChorus && step === 14)) {
      this._playBgmKick(dest, t, 0.46);
    }
    if (step === 4 || step === 12) {
      this._playBgmSnare(dest, t, 0.32, false);
    }
    if (step === 0 || step === 6 || step === 12) {
      this._playBgmTimpani(dest, midiToFreq(rootMidi), t, 0.28);
    }
    if ((bar === 7 || bar === 15) && step >= 10) {
      const tomP = 250 - (step - 10) * 24;
      this._playBgmTom(dest, Math.max(95, tomP), t, 0.28);
    }
    if (step === 0 && (bar === 0 || bar === 8)) {
      this._playBgmCymbalSwell(dest, t, 1.3, 0.17);
    }

    // 5. 緊迫の主旋律（高揚リード＋オクターブ下ブラス）
    for (const [s, note, dur, vel] of melBar) {
      if (s === step) {
        const freq = noteToFreq(note);
        this._playBgmHeroLead(dest, freq, t, sd * dur * 0.94, vel * 0.23, 0.08);
        this._playBgmBrass(dest, freq * 0.5, t, sd * dur * 0.94, vel * (isChorus ? 0.22 : 0.16), -0.14);
        if (loopCount > 0 && isChorus) {
          this._playBgmStringsNote(dest, freq, t, sd * dur * 0.96, vel * 0.10, 0.24);
        }
      }
    }
  }

  // --- 曲5: 勝利（祝福のファンファーレ＆華やかな凱旋マーチ・F Major） ---
  _arrangeVictoryStep(dest, chord, bassNote, melBar, bar, step, loopCount, t, sd) {
    const isIntro = bar < 2;
    const rootMidi = noteToMidi(bassNote);

    // 1. 華麗なブラス＆弦楽和音
    if (step === 0) {
      this._playBgmChordPad(dest, chord, t, sd * 15.4, isIntro ? 0.28 : 0.21, 'strings', 3400);
      this._playBgmStabChord(dest, chord, t, sd * 4.0, isIntro ? 0.25 : 0.16, 3600);
    }
    if (isIntro && step === 8) {
      this._playBgmStabChord(dest, chord, t, sd * 6.0, 0.22, 3800);
    }

    // 2. 堂々たるベース
    if (step === 0) this._playBgmBass(dest, rootMidi, t, sd * 7.2, 0.32, 'orchestral');
    if (step === 8) this._playBgmBass(dest, rootMidi + 7, t, sd * 3.8, 0.24, 'punch');
    if (step === 12) this._playBgmBass(dest, rootMidi + 12, t, sd * 3.6, 0.24, 'punch');

    // 3. 祝福のハープ＆ベルアルペジオ
    if (step % 2 === 0) {
      const idx = (step / 2) % chord.length;
      this._playBgmHarp(dest, noteToFreq(chord[idx]) * 2, t, sd * 3.2, isIntro ? 0.18 : 0.13, (idx % 2 ? 0.45 : -0.45));
    }

    // 4. ティンパニ＋凱旋ドラム（イントロ末に華やかなロール、ループは晴れやかなマーチ）
    if (step === 0) {
      this._playBgmTimpani(dest, midiToFreq(rootMidi), t, 0.38);
      this._playBgmKick(dest, t, 0.32);
    }
    if (isIntro) {
      if (bar === 1 && step >= 8) {
        this._playBgmSnare(dest, t, 0.14 + (step - 8) * 0.025, true);
      }
      if (bar === 0 && step === 0) {
        this._playBgmCymbalSwell(dest, t, 1.4, 0.16);
      }
    } else {
      if (step === 8) this._playBgmKick(dest, t, 0.30);
      if (step === 4 || step === 12) this._playBgmSnare(dest, t, 0.22, false);
      if (step === 0 && bar === 2) this._playBgmCymbalSwell(dest, t, 1.2, 0.15);
    }

    // 5. 栄光のブラス＆ベル主旋律
    for (const [s, note, dur, vel] of melBar) {
      if (s === step) {
        const freq = noteToFreq(note);
        this._playBgmBrass(dest, freq, t, sd * dur * 0.96, vel * 0.28, 0.0);
        this._playBgmBell(dest, freq * 2, t, sd * Math.min(dur, 6), vel * 0.09, 0.22);
      }
    }
  }

  // =========================================================================
  // BGM用 カスタム楽器シンセ（全楽器ゼロ設計・ボイス数制限付き）
  // =========================================================================

  _canSpawnBgm(cost = 1) {
    if (this._activeBgmVoices + cost > this._maxBgmVoices) return false;
    this._activeBgmVoices += cost;
    return true;
  }

  _trackVoiceEnd(node, type, cost = 1) {
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      if (type === 'bgm') this._activeBgmVoices = Math.max(0, this._activeBgmVoices - cost);
      else this._activeSfxVoices = Math.max(0, this._activeSfxVoices - cost);
    };
    node.onended = release;
  }

  _connectWithPan(node, dest, pan = 0) {
    if (pan !== 0 && typeof this.ctx.createStereoPanner === 'function') {
      const p = this.ctx.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      node.connect(p);
      p.connect(dest);
      return p;
    }
    node.connect(dest);
    return node;
  }

  _playBgmBrass(dest, freq, t, dur, vol, pan = 0) {
    if (!this._canSpawnBgm(2)) return;
    const ctx = this.ctx;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(Math.max(320, freq * 1.1), t);
    filter.frequency.exponentialRampToValueAtTime(Math.min(5400, freq * 5.8), t + Math.min(0.09, dur * 0.35));
    filter.frequency.exponentialRampToValueAtTime(Math.min(3400, freq * 3.2), t + dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.045);
    env.gain.setValueAtTime(vol * 0.86, t + Math.max(0.06, dur * 0.72));
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08);

    const detunes = [-8, 8];
    detunes.forEach((d, idx) => {
      const osc = ctx.createOscillator();
      if (this._waves.brass) osc.setPeriodicWave(this._waves.brass);
      else osc.type = 'sawtooth';
      // わずかなリップ・スラーで生ブラスの息吹
      osc.frequency.setValueAtTime(freq * 0.992, t);
      osc.frequency.exponentialRampToValueAtTime(freq, t + 0.032);
      osc.detune.value = d;
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + dur + 0.1);
      if (idx === 0) this._trackVoiceEnd(osc, 'bgm', 2);
    });

    filter.connect(env);
    this._connectWithPan(env, dest, pan);
    if (this.reverbSend) env.connect(this.reverbSend);
  }

  _playBgmHeroLead(dest, freq, t, dur, vol, pan = 0) {
    if (!this._canSpawnBgm(2)) return;
    const ctx = this.ctx;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 2.0;
    filter.frequency.setValueAtTime(Math.min(6800, freq * 6.5), t);
    filter.frequency.exponentialRampToValueAtTime(Math.min(4200, freq * 3.6), t + dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.018);
    env.gain.setValueAtTime(vol * 0.85, t + Math.max(0.03, dur * 0.78));
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.07);

    // 表現力豊かなビブラート（音の後半で揺れる）
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 5.6;
    lfoGain.gain.setValueAtTime(0, t);
    lfoGain.gain.linearRampToValueAtTime(freq * 0.009, t + Math.min(0.18, dur * 0.6));
    lfo.connect(lfoGain);
    lfo.start(t);
    lfo.stop(t + dur + 0.08);

    [-6, 6].forEach((d, idx) => {
      const osc = ctx.createOscillator();
      if (this._waves.lead) osc.setPeriodicWave(this._waves.lead);
      else osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      osc.detune.value = d;
      lfoGain.connect(osc.frequency);
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + dur + 0.09);
      if (idx === 0) this._trackVoiceEnd(osc, 'bgm', 2);
    });

    filter.connect(env);
    this._connectWithPan(env, dest, pan);
    if (this.delaySend) env.connect(this.delaySend);
    if (this.reverbSend) env.connect(this.reverbSend);
  }

  _playBgmChordPad(dest, notes, t, dur, vol, timbre = 'strings', cutoff = 2200) {
    if (!notes || !notes.length) return;
    if (!this._canSpawnBgm(notes.length)) return;
    const ctx = this.ctx;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.9;
    filter.frequency.setValueAtTime(cutoff * 0.65, t);
    filter.frequency.linearRampToValueAtTime(cutoff, t + Math.min(0.28, dur * 0.3));
    filter.frequency.linearRampToValueAtTime(cutoff * 0.78, t + dur);

    const env = ctx.createGain();
    const perNoteVol = vol / Math.sqrt(notes.length);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(perNoteVol, t + Math.min(0.18, dur * 0.25));
    env.gain.setValueAtTime(perNoteVol * 0.88, t + Math.max(0.2, dur * 0.82));
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.14);

    notes.forEach((n, idx) => {
      const osc = ctx.createOscillator();
      if (timbre === 'strings' && this._waves.strings) osc.setPeriodicWave(this._waves.strings);
      else osc.type = 'sawtooth';
      osc.frequency.value = noteToFreq(n);
      osc.detune.value = (idx - (notes.length - 1) / 2) * 7;
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + dur + 0.16);
      if (idx === 0) this._trackVoiceEnd(osc, 'bgm', notes.length);
    });

    filter.connect(env);
    env.connect(dest);
    if (this.reverbSend) env.connect(this.reverbSend);
  }

  _playBgmChoirChord(dest, notes, vowel, t, dur, vol) {
    if (!notes || !notes.length) return;
    if (!this._canSpawnBgm(notes.length)) return;
    const ctx = this.ctx;

    // 母音フォルマント（A / O / U）の並列2バンドパス
    const formants = {
      a: [730, 1120],
      o: [540, 860],
      u: [320, 820],
    }[vowel] || [700, 1100];

    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.value = formants[0];
    f1.Q.value = 4.2;

    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.value = formants[1];
    f2.Q.value = 5.0;

    const mix = ctx.createGain();
    const env = ctx.createGain();
    const level = (vol * 1.45) / Math.sqrt(notes.length);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(level, t + 0.14);
    env.gain.setValueAtTime(level * 0.9, t + Math.max(0.18, dur * 0.8));
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.18);

    const g1 = ctx.createGain(); g1.gain.value = 0.72;
    const g2 = ctx.createGain(); g2.gain.value = 0.55;
    f1.connect(g1); g1.connect(env);
    f2.connect(g2); g2.connect(env);

    notes.forEach((n, idx) => {
      const osc = ctx.createOscillator();
      if (this._waves.choir) osc.setPeriodicWave(this._waves.choir);
      else osc.type = 'sawtooth';
      osc.frequency.value = noteToFreq(n);
      osc.detune.value = (idx - 1.5) * 9;
      osc.connect(mix);
      osc.start(t);
      osc.stop(t + dur + 0.2);
      if (idx === 0) this._trackVoiceEnd(osc, 'bgm', notes.length);
    });

    mix.connect(f1);
    mix.connect(f2);
    env.connect(dest);
    if (this.reverbSend) env.connect(this.reverbSend);
  }

  _playBgmStabChord(dest, notes, t, dur, vol, cutoff = 3000) {
    if (!notes || !notes.length) return;
    if (!this._canSpawnBgm(notes.length)) return;
    const ctx = this.ctx;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 1.4;
    filter.frequency.setValueAtTime(cutoff, t);
    filter.frequency.exponentialRampToValueAtTime(750, t + dur);

    const env = ctx.createGain();
    const level = vol / Math.sqrt(notes.length);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(level, t + 0.014);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.04);

    notes.forEach((n, idx) => {
      const osc = ctx.createOscillator();
      if (this._waves.brass) osc.setPeriodicWave(this._waves.brass);
      else osc.type = 'sawtooth';
      osc.frequency.value = noteToFreq(n);
      osc.detune.value = (idx - 1.5) * 6;
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + dur + 0.06);
      if (idx === 0) this._trackVoiceEnd(osc, 'bgm', notes.length);
    });

    filter.connect(env);
    env.connect(dest);
  }

  _playBgmStringsNote(dest, freq, t, dur, vol, pan = 0) {
    if (!this._canSpawnBgm(1)) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    if (this._waves.strings) osc.setPeriodicWave(this._waves.strings);
    else osc.type = 'sawtooth';
    osc.frequency.value = freq;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = Math.min(4800, freq * 3.8);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.08);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.1);

    osc.connect(filter);
    filter.connect(env);
    this._connectWithPan(env, dest, pan);
    osc.start(t);
    osc.stop(t + dur + 0.12);
    this._trackVoiceEnd(osc, 'bgm', 1);
  }

  _playBgmSpiccato(dest, freq, t, dur, vol, pan = 0) {
    if (!this._canSpawnBgm(1)) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    if (this._waves.strings) osc.setPeriodicWave(this._waves.strings);
    else osc.type = 'sawtooth';
    osc.frequency.value = freq;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(Math.min(3400, freq * 2.8), t);
    filter.Q.value = 1.2;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(0.14, dur));

    osc.connect(filter);
    filter.connect(env);
    this._connectWithPan(env, dest, pan);
    osc.start(t);
    osc.stop(t + Math.min(0.16, dur + 0.02));
    this._trackVoiceEnd(osc, 'bgm', 1);
  }

  _playBgmHarp(dest, freq, t, dur, vol, pan = 0) {
    if (!this._canSpawnBgm(1)) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    if (this._waves.harp) osc.setPeriodicWave(this._waves.harp);
    else osc.type = 'triangle';
    osc.frequency.value = freq;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(6200, freq * 5.0), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(400, freq * 1.3), t + dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(filter);
    filter.connect(env);
    this._connectWithPan(env, dest, pan);
    if (this.delaySend) env.connect(this.delaySend);
    osc.start(t);
    osc.stop(t + dur + 0.03);
    this._trackVoiceEnd(osc, 'bgm', 1);
  }

  _playBgmBossArp(dest, freq, t, dur, vol, pan = 0) {
    if (!this._canSpawnBgm(1)) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = freq;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 3.2;
    filter.frequency.setValueAtTime(Math.min(6500, freq * 5.2), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(500, freq * 1.4), t + dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(filter);
    filter.connect(env);
    this._connectWithPan(env, dest, pan);
    if (this.delaySend) env.connect(this.delaySend);
    osc.start(t);
    osc.stop(t + dur + 0.03);
    this._trackVoiceEnd(osc, 'bgm', 1);
  }

  _playBgmBell(dest, freq, t, dur, vol, pan = 0) {
    if (!this._canSpawnBgm(2)) return;
    const ctx = this.ctx;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.15);

    [1, 2.756].forEach((ratio, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq * ratio;
      const g = ctx.createGain();
      g.gain.value = idx === 0 ? 1.0 : 0.35;
      osc.connect(g);
      g.connect(env);
      osc.start(t);
      osc.stop(t + dur + 0.18);
      if (idx === 0) this._trackVoiceEnd(osc, 'bgm', 2);
    });

    this._connectWithPan(env, dest, pan);
    if (this.reverbSend) env.connect(this.reverbSend);
  }

  _playBgmBass(dest, noteOrMidi, t, dur, vol, style = 'orchestral') {
    if (!this._canSpawnBgm(2)) return;
    const ctx = this.ctx;
    const freq = typeof noteOrMidi === 'number' ? midiToFreq(noteOrMidi) : noteToFreq(noteOrMidi);

    // 2層ベース: サブ正弦波（芯）＋ 倍音ノコギリ（タブレット内蔵スピーカーでの視認性）
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = freq;

    const edge = ctx.createOscillator();
    edge.type = 'sawtooth';
    edge.frequency.value = freq * (style === 'drive' ? 2 : 1);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const startCut = style === 'drive' ? 980 : style === 'punch' ? 820 : 520;
    filter.frequency.setValueAtTime(startCut, t);
    filter.frequency.exponentialRampToValueAtTime(220, t + dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vol, t + (style === 'orchestral' ? 0.04 : 0.008));
    env.gain.setValueAtTime(vol * 0.82, t + Math.max(0.05, dur * 0.72));
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.04);

    const subG = ctx.createGain(); subG.gain.value = 0.75;
    const edgeG = ctx.createGain(); edgeG.gain.value = style === 'drive' ? 0.45 : 0.32;

    sub.connect(subG); subG.connect(env);
    edge.connect(filter); filter.connect(edgeG); edgeG.connect(env);
    env.connect(dest);

    sub.start(t); edge.start(t);
    sub.stop(t + dur + 0.06); edge.stop(t + dur + 0.06);
    this._trackVoiceEnd(sub, 'bgm', 2);
  }

  _playBgmKick(dest, t, vol) {
    if (!this._canSpawnBgm(1)) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, t);
    osc.frequency.exponentialRampToValueAtTime(44, t + 0.09);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);

    osc.connect(env);
    env.connect(dest);
    osc.start(t);
    osc.stop(t + 0.24);
    this._trackVoiceEnd(osc, 'bgm', 1);
  }

  _playBgmSnare(dest, t, vol, isGhost = false) {
    if (!this._canSpawnBgm(2)) return;
    const ctx = this.ctx;
    const dur = isGhost ? 0.085 : 0.16;

    // 胴鳴り
    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(215, t);
    body.frequency.exponentialRampToValueAtTime(125, t + 0.055);
    const bodyEnv = ctx.createGain();
    bodyEnv.gain.setValueAtTime(vol * 0.55, t);
    bodyEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    body.connect(bodyEnv);
    bodyEnv.connect(dest);

    // スナッピー（耳に刺さらない中域中心BPF）
    const noise = ctx.createBufferSource();
    noise.buffer = this._noisePink;
    const bpf = ctx.createBiquadFilter();
    bpf.type = 'bandpass';
    bpf.frequency.value = isGhost ? 1500 : 1950;
    bpf.Q.value = 1.1;
    const nEnv = ctx.createGain();
    nEnv.gain.setValueAtTime(vol * 0.65, t);
    nEnv.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    noise.connect(bpf);
    bpf.connect(nEnv);
    nEnv.connect(dest);
    if (!isGhost && this.reverbSend) nEnv.connect(this.reverbSend);

    body.start(t); body.stop(t + 0.11);
    noise.start(t, Math.random() * 0.8, dur + 0.02);
    this._trackVoiceEnd(noise, 'bgm', 2);
  }

  _playBgmTom(dest, freq, t, vol) {
    if (!this._canSpawnBgm(1)) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq * 1.38, t);
    osc.frequency.exponentialRampToValueAtTime(freq, t + 0.12);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);

    osc.connect(env);
    env.connect(dest);
    osc.start(t);
    osc.stop(t + 0.26);
    this._trackVoiceEnd(osc, 'bgm', 1);
  }

  _playBgmTimpani(dest, freq, t, vol) {
    if (!this._canSpawnBgm(2)) return;
    const ctx = this.ctx;
    const baseFreq = clamp(freq, 52, 165);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(baseFreq * 1.24, t);
    osc1.frequency.exponentialRampToValueAtTime(baseFreq, t + 0.065);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(baseFreq * 1.5, t);
    osc2.frequency.exponentialRampToValueAtTime(baseFreq * 1.48, t + 0.18);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.52);

    const g2 = ctx.createGain(); g2.gain.value = 0.28;
    osc1.connect(env);
    osc2.connect(g2); g2.connect(env);
    env.connect(dest);
    if (this.reverbSend) env.connect(this.reverbSend);

    osc1.start(t); osc1.stop(t + 0.55);
    osc2.start(t); osc2.stop(t + 0.35);
    this._trackVoiceEnd(osc1, 'bgm', 2);
  }

  _playBgmCymbalSwell(dest, t, dur, vol) {
    if (!this._canSpawnBgm(1)) return;
    const ctx = this.ctx;
    const noise = ctx.createBufferSource();
    noise.buffer = this._noiseWhite;

    const hpf = ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.value = 4600;
    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(9200, t);
    lpf.frequency.exponentialRampToValueAtTime(3200, t + dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    noise.connect(hpf);
    hpf.connect(lpf);
    lpf.connect(env);
    env.connect(dest);
    if (this.reverbSend) env.connect(this.reverbSend);

    noise.start(t, Math.random() * 0.4, dur + 0.05);
    this._trackVoiceEnd(noise, 'bgm', 1);
  }

  // =========================================================================
  // SE 共通ヘルパー（多層物理シンセ基盤）
  // =========================================================================

  _canSpawnSfx(cost = 1) {
    if (this._activeSfxVoices + cost > this._maxSfxVoices) return false;
    this._activeSfxVoices += cost;
    return true;
  }

  _makeSfxRoot(vol, pan = 0, reverbAmount = 0.25, delayAmount = 0) {
    const ctx = this.ctx;
    const root = ctx.createGain();
    root.gain.value = vol;
    this._connectWithPan(root, this.sfxBus, pan);

    if (reverbAmount > 0 && this.reverbSend) {
      const rs = ctx.createGain();
      rs.gain.value = reverbAmount;
      root.connect(rs);
      rs.connect(this.reverbSend);
    }
    if (delayAmount > 0 && this.delaySend) {
      const ds = ctx.createGain();
      ds.gain.value = delayAmount;
      root.connect(ds);
      ds.connect(this.delaySend);
    }
    return root;
  }

  _sfxSubPunch(dest, t, startHz, endHz, dur, gainVal) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, endHz), t + dur * 0.72);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainVal, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(g);
    g.connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.02);
    return osc;
  }

  _sfxNoiseLayer(dest, buffer, t, dur, { filterType = 'bandpass', freqStart = 1200, freqEnd = 600, q = 1.2, attack = 0.01, gainVal = 0.5, distort = false } = {}) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const flt = ctx.createBiquadFilter();
    flt.type = filterType;
    flt.Q.value = q;
    flt.frequency.setValueAtTime(Math.max(40, freqStart), t);
    if (freqEnd !== freqStart) {
      flt.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + dur);
    }

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainVal, t + Math.max(0.002, attack));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(flt);
    if (distort && this._driveCurveSoft) {
      const ws = ctx.createWaveShaper();
      ws.curve = this._driveCurveSoft;
      flt.connect(ws);
      ws.connect(g);
    } else {
      flt.connect(g);
    }
    g.connect(dest);

    src.start(t, Math.random() * 0.5, dur + 0.04);
    return src;
  }

  _sfxToneLayer(dest, t, { type = 'triangle', wave = null, freqStart = 440, freqEnd = 440, dur = 0.25, attack = 0.005, gainVal = 0.3, detune = 0 } = {}) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    if (wave) osc.setPeriodicWave(wave);
    else osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freqStart), t);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + dur);
    }
    osc.detune.value = detune;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainVal, t + Math.max(0.002, attack));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(g);
    g.connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.03);
    return osc;
  }

  _resolveSfxName(sfxName, options) {
    if (!sfxName) return 'ui_click';
    if (sfxName === 'breath' && options && options.element) {
      return `breath_${options.element}`;
    }
    const aliases = {
      tail: 'hit_heavy',
      click: 'ui_click',
      confirm: 'ui_confirm',
      cancel: 'ui_cancel',
      fanfare: 'ui_fanfare',
    };
    return aliases[sfxName] || sfxName;
  }

  // =========================================================================
  // 全26種 プロ品質 4層SEハンドラ
  // =========================================================================

  _sfxHandlers() {
    return {
      // --- 1. ドラゴン咆哮（低音うなり＋声帯グロウル＋3連フォルマント＋野獣ブレスノイズ） ---
      roar(t, { pitch, vol, pan }) {
        if (!this._canSpawnSfx(6)) return;
        this._duckBgm(0.52, 0.38, 0.45);
        const ctx = this.ctx;
        const root = this._makeSfxRoot(vol * 1.15, pan, 0.48, 0.14);
        const dur = 1.25;

        // 層1: 腹の底から響くサブうなり（AMグロウル揺れ付き）
        const sub = ctx.createOscillator();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(68 * pitch, t);
        sub.frequency.exponentialRampToValueAtTime(92 * pitch, t + 0.22);
        sub.frequency.exponentialRampToValueAtTime(42 * pitch, t + dur);

        const subGain = ctx.createGain();
        subGain.gain.setValueAtTime(0.0001, t);
        subGain.gain.linearRampToValueAtTime(0.68, t + 0.10);
        subGain.gain.setValueAtTime(0.58, t + 0.55);
        subGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

        sub.connect(subGain);
        subGain.connect(root);
        sub.start(t);
        sub.stop(t + dur + 0.05);
        this._trackVoiceEnd(sub, 'sfx', 6);

        // 層2: 声帯パルス（2本デチューン＋低周波グロウル変調 → 歪み → 並列フォルマント3帯域）
        const vocalMix = ctx.createGain();
        const growlLfo = ctx.createOscillator();
        const growlDepth = ctx.createGain();
        growlLfo.frequency.setValueAtTime(28, t);
        growlLfo.frequency.linearRampToValueAtTime(19, t + dur);
        growlDepth.gain.value = 18 * pitch;
        growlLfo.connect(growlDepth);
        growlLfo.start(t);
        growlLfo.stop(t + dur + 0.05);

        [1.0, 1.018].forEach((mult) => {
          const v = ctx.createOscillator();
          v.type = 'sawtooth';
          v.frequency.setValueAtTime(128 * pitch * mult, t);
          v.frequency.exponentialRampToValueAtTime(196 * pitch * mult, t + 0.20);
          v.frequency.exponentialRampToValueAtTime(145 * pitch * mult, t + 0.62);
          v.frequency.exponentialRampToValueAtTime(76 * pitch * mult, t + dur);
          growlDepth.connect(v.frequency);
          v.connect(vocalMix);
          v.start(t);
          v.stop(t + dur + 0.05);
        });

        const drive = ctx.createWaveShaper();
        drive.curve = this._driveCurveHard;
        vocalMix.connect(drive);

        // 3つの口腔フォルマント（喉380Hz / 口腔920Hz / 牙の咆哮エッジ2050Hz）
        const formants = [
          { start: 340, peak: 520, end: 290, q: 3.4, g: 0.56 },
          { start: 820, peak: 1240, end: 680, q: 3.8, g: 0.44 },
          { start: 1800, peak: 2650, end: 1350, q: 2.8, g: 0.26 },
        ];
        formants.forEach((fm) => {
          const f = ctx.createBiquadFilter();
          f.type = 'bandpass';
          f.Q.value = fm.q;
          f.frequency.setValueAtTime(fm.start, t);
          f.frequency.exponentialRampToValueAtTime(fm.peak, t + 0.22);
          f.frequency.exponentialRampToValueAtTime(fm.end, t + dur);

          const fg = ctx.createGain();
          fg.gain.setValueAtTime(0.0001, t);
          fg.gain.linearRampToValueAtTime(fm.g, t + 0.09);
          fg.gain.setValueAtTime(fm.g * 0.85, t + 0.58);
          fg.gain.exponentialRampToValueAtTime(0.0001, t + dur);

          drive.connect(f);
          f.connect(fg);
          fg.connect(root);
        });

        // 層3: 喉の激しい息＆空気の咆哮ノイズ
        this._sfxNoiseLayer(root, this._noiseBrown, t, dur * 0.95, {
          filterType: 'bandpass', freqStart: 420, freqEnd: 180, q: 1.0, attack: 0.08, gainVal: 0.55, distort: true,
        });
        this._sfxNoiseLayer(root, this._noisePink, t + 0.04, dur * 0.82, {
          filterType: 'bandpass', freqStart: 1600, freqEnd: 780, q: 1.6, attack: 0.12, gainVal: 0.34, distort: false,
        });
      },

      // --- 2. 巨大な翼の風切り音 ---
      wing(t, { pitch, vol, pan }) {
        if (!this._canSpawnSfx(3)) return;
        const root = this._makeSfxRoot(vol, pan, 0.26, 0.06);
        const dur = 0.44;
        // 層1: 空気塊を押し下げる低域ドスン
        const sub = this._sfxSubPunch(root, t + 0.04, 105 * pitch, 34 * pitch, 0.30, 0.62);
        this._trackVoiceEnd(sub, 'sfx', 3);
        // 層2: 重厚な羽ばたきの風圧スウィープ
        this._sfxNoiseLayer(root, this._noiseBrown, t, dur, {
          filterType: 'lowpass', freqStart: 620 * pitch, freqEnd: 150, q: 1.8, attack: 0.07, gainVal: 0.72,
        });
        // 層3: 翼膜が風を切る高域シューッ
        this._sfxNoiseLayer(root, this._noisePink, t + 0.03, dur * 0.78, {
          filterType: 'bandpass', freqStart: 1450 * pitch, freqEnd: 480, q: 1.5, attack: 0.05, gainVal: 0.36,
        });
      },

      // --- 3. 噛みつき（強靭な顎のクラッシュ） ---
      bite(t, { pitch, vol, pan }) {
        if (!this._canSpawnSfx(4)) return;
        const root = this._makeSfxRoot(vol * 1.05, pan, 0.22, 0);
        // 層1: 顎が噛み合う重い衝撃（2段クランチ）
        const s = this._sfxSubPunch(root, t, 195 * pitch, 42 * pitch, 0.20, 0.78);
        this._trackVoiceEnd(s, 'sfx', 4);
        this._sfxSubPunch(root, t + 0.038, 150 * pitch, 36 * pitch, 0.18, 0.54);
        // 層2: 牙の硬質な噛み砕きノイズ
        this._sfxNoiseLayer(root, this._noiseWhite, t, 0.14, {
          filterType: 'bandpass', freqStart: 2400 * pitch, freqEnd: 620, q: 1.8, attack: 0.002, gainVal: 0.64, distort: true,
        });
        // 層3: 牙の金属的クリックエッジ
        this._sfxToneLayer(root, t, {
          type: 'sawtooth', freqStart: 880 * pitch, freqEnd: 190 * pitch, dur: 0.065, attack: 0.002, gainVal: 0.30,
        });
      },

      // --- 4. 爪撃（空間を引き裂く鋭いスラッシュ） ---
      claw(t, { pitch, vol, pan }) {
        if (!this._canSpawnSfx(4)) return;
        const root = this._makeSfxRoot(vol, pan, 0.28, 0.08);
        // 層1: 振り抜きの低域風圧
        const s = this._sfxSubPunch(root, t + 0.015, 160 * pitch, 50 * pitch, 0.16, 0.50);
        this._trackVoiceEnd(s, 'sfx', 4);
        // 層2: 3本の爪が空気を切り裂く鋭いハイスウィープ
        this._sfxNoiseLayer(root, this._noiseWhite, t, 0.22, {
          filterType: 'bandpass', freqStart: 4800 * pitch, freqEnd: 1100 * pitch, q: 2.6, attack: 0.003, gainVal: 0.60,
        });
        // 層3: 鋭利な金属的閃光音（2連スラッシュ）
        this._sfxToneLayer(root, t, {
          type: 'sawtooth', freqStart: 1850 * pitch, freqEnd: 460 * pitch, dur: 0.11, attack: 0.002, gainVal: 0.22,
        });
        this._sfxToneLayer(root, t + 0.032, {
          type: 'triangle', freqStart: 2450 * pitch, freqEnd: 680 * pitch, dur: 0.12, attack: 0.002, gainVal: 0.20,
        });
      },

      // --- 5. 軽ヒット ---
      hit_light(t, { pitch, vol, pan }) {
        if (!this._canSpawnSfx(3)) return;
        const root = this._makeSfxRoot(vol * 0.92, pan, 0.18, 0);
        const s = this._sfxSubPunch(root, t, 210 * pitch, 58 * pitch, 0.14, 0.66);
        this._trackVoiceEnd(s, 'sfx', 3);
        this._sfxNoiseLayer(root, this._noisePink, t, 0.10, {
          filterType: 'bandpass', freqStart: 1900 * pitch, freqEnd: 650, q: 1.4, attack: 0.002, gainVal: 0.52,
        });
        this._sfxToneLayer(root, t, {
          type: 'triangle', freqStart: 620 * pitch, freqEnd: 180 * pitch, dur: 0.07, attack: 0.002, gainVal: 0.26,
        });
      },

      // --- 6. 重ヒット ---
      hit_heavy(t, { pitch, vol, pan }) {
        if (!this._canSpawnSfx(4)) return;
        this._duckBgm(0.72, 0.08, 0.25);
        const root = this._makeSfxRoot(vol * 1.12, pan, 0.30, 0.04);
        // 層1: 骨まで響く重低音ドゴォン
        const s = this._sfxSubPunch(root, t, 175 * pitch, 34 * pitch, 0.34, 0.92);
        this._trackVoiceEnd(s, 'sfx', 4);
        // 層2: 歪み付きクラッシュボディ
        this._sfxNoiseLayer(root, this._noiseBrown, t, 0.28, {
          filterType: 'lowpass', freqStart: 1400 * pitch, freqEnd: 220, q: 1.4, attack: 0.002, gainVal: 0.78, distort: true,
        });
        // 層3: 衝撃波の破裂高域
        this._sfxNoiseLayer(root, this._noiseWhite, t, 0.13, {
          filterType: 'bandpass', freqStart: 3200 * pitch, freqEnd: 950, q: 1.3, attack: 0.001, gainVal: 0.45,
        });
        this._sfxToneLayer(root, t, {
          type: 'sawtooth', freqStart: 420 * pitch, freqEnd: 78 * pitch, dur: 0.16, attack: 0.002, gainVal: 0.32,
        });
      },

      // --- 7. 会心の一撃（クリティカル・超爽快インパクト） ---
      hit_crit(t, { pitch, vol, pan }) {
        if (!this._canSpawnSfx(6)) return;
        this._duckBgm(0.48, 0.18, 0.38);
        const root = this._makeSfxRoot(vol * 1.18, pan, 0.42, 0.16);
        // 層1: 瞬間重低音ボム
        const s = this._sfxSubPunch(root, t, 220 * pitch, 30 * pitch, 0.46, 0.96);
        this._trackVoiceEnd(s, 'sfx', 6);
        // 層2: 激しい破裂音
        this._sfxNoiseLayer(root, this._noiseBrown, t, 0.36, {
          filterType: 'lowpass', freqStart: 2200, freqEnd: 240, q: 1.6, attack: 0.001, gainVal: 0.80, distort: true,
        });
        // 層3: 空間を割る金属フラッシュ＆高域きらめき和音
        this._sfxToneLayer(root, t, {
          type: 'sawtooth', freqStart: 1320 * pitch, freqEnd: 220 * pitch, dur: 0.22, attack: 0.001, gainVal: 0.34,
        });
        [1046.5, 1567.98, 2093.0].forEach((f, i) => {
          this._sfxToneLayer(root, t + i * 0.018, {
            type: 'sine', freqStart: f * pitch, freqEnd: f * pitch * 1.02, dur: 0.38, attack: 0.004, gainVal: 0.22,
          });
        });
      },

      // --- 8. 炎ブレス（轟炎・火柱噴射＋爆ぜる火の粉） ---
      breath_fire(t, { pitch, vol, pan }) {
        if (!this._canSpawnSfx(6)) return;
        this._duckBgm(0.62, 0.35, 0.42);
        const root = this._makeSfxRoot(vol * 1.12, pan, 0.38, 0.10);
        const dur = 1.05;
        // 層1: 爆炎点火の重低音ボッ！
        const s = this._sfxSubPunch(root, t, 145 * pitch, 38 * pitch, 0.45, 0.84);
        this._trackVoiceEnd(s, 'sfx', 6);
        // 層2: 轟々と燃え盛る火炎ジェット（低中域ドライブノイズ）
        this._sfxNoiseLayer(root, this._noiseBrown, t, dur, {
          filterType: 'lowpass', freqStart: 1200 * pitch, freqEnd: 280, q: 2.2, attack: 0.04, gainVal: 0.85, distort: true,
        });
        // 層3: 炎のうねり（中域レゾナントスウィープ）
        this._sfxNoiseLayer(root, this._noisePink, t + 0.03, dur * 0.9, {
          filterType: 'bandpass', freqStart: 1950 * pitch, freqEnd: 520, q: 2.4, attack: 0.06, gainVal: 0.54, distort: true,
        });
        // 層4: パチパチ弾ける火の粉クラックル
        for (let i = 0; i < 6; i++) {
          this._sfxNoiseLayer(root, this._noiseWhite, t + 0.08 + i * 0.12 + Math.random() * 0.05, 0.035, {
            filterType: 'highpass', freqStart: 4200 + i * 350, freqEnd: 3600, q: 2.0, attack: 0.001, gainVal: 0.24,
          });
        }
      },

      // --- 9. 氷ブレス（氷晶・凍結クラック＋結晶チャイム＋冷気風） ---
      breath_ice(t, { pitch, vol, pan }) {
        if (!this._canSpawnSfx(6)) return;
        this._duckBgm(0.68, 0.30, 0.40);
        const root = this._makeSfxRoot(vol * 1.05, pan, 0.48, 0.22);
        const dur = 0.95;
        // 層1: 氷塊が張り詰める低圧衝撃
        const s = this._sfxSubPunch(root, t, 150 * pitch, 48 * pitch, 0.28, 0.56);
        this._trackVoiceEnd(s, 'sfx', 6);
        // 層2: 凍てつく吹雪ハイパスノイズ
        this._sfxNoiseLayer(root, this._noiseWhite, t, dur, {
          filterType: 'bandpass', freqStart: 5600 * pitch, freqEnd: 2400 * pitch, q: 2.8, attack: 0.03, gainVal: 0.42,
        });
        // 層3: ピキピキと凍りつく結晶チャイム群（非整数倍音でガラス・氷の質感）
        const freqs = [2093, 2637, 3136, 3951, 4698];
        freqs.forEach((f, idx) => {
          const dt = t + 0.02 + idx * 0.085;
          this._sfxToneLayer(root, dt, {
            type: 'sine', freqStart: f * pitch, freqEnd: f * pitch * 0.99, dur: 0.36, attack: 0.002, gainVal: 0.19,
          });
          this._sfxToneLayer(root, dt, {
            type: 'triangle', freqStart: f * 1.414 * pitch, freqEnd: f * 1.40 * pitch, dur: 0.18, attack: 0.002, gainVal: 0.11,
          });
        });
      },

      // --- 10. 水ブレス（奔流・濁流スウィープ＋飛沫バブル＋大波） ---
      breath_water(t, { pitch, vol, pan }) {
        if (!this._canSpawnSfx(6)) return;
        this._duckBgm(0.65, 0.30, 0.40);
        const root = this._makeSfxRoot(vol * 1.08, pan, 0.42, 0.14);
        const dur = 0.98;
        // 層1: 大波が押し寄せる低域うねり
        const s = this._sfxSubPunch(root, t, 125 * pitch, 42 * pitch, 0.46, 0.72);
        this._trackVoiceEnd(s, 'sfx', 6);
        // 層2: 二重レゾナント水流ノイズ（うねる奔流）
        this._sfxNoiseLayer(root, this._noisePink, t, dur, {
          filterType: 'bandpass', freqStart: 580 * pitch, freqEnd: 1650 * pitch, q: 3.0, attack: 0.05, gainVal: 0.72,
        });
        this._sfxNoiseLayer(root, this._noiseBrown, t + 0.05, dur * 0.92, {
          filterType: 'lowpass', freqStart: 950, freqEnd: 320, q: 1.5, attack: 0.06, gainVal: 0.62,
        });
        // 層3: 弾ける水飛沫バブル（上昇ピッチの短い水滴群）
        for (let i = 0; i < 6; i++) {
          const base = (360 + i * 115) * pitch;
          this._sfxToneLayer(root, t + 0.06 + i * 0.095, {
            type: 'sine', freqStart: base, freqEnd: base * 1.85, dur: 0.075, attack: 0.004, gainVal: 0.18,
          });
        }
      },

      // --- 11. 雷ブレス（雷鳴・電撃スパーク→轟く落雷ロール） ---
      breath_thunder(t, { pitch, vol, pan }) {
        if (!this._canSpawnSfx(6)) return;
        this._duckBgm(0.50, 0.35, 0.48);
        const root = this._makeSfxRoot(vol * 1.16, pan, 0.50, 0.18);
        const dur = 1.15;
        // 層1: 0msの鮮烈な放電クラック（高圧スパーク）
        this._sfxNoiseLayer(root, this._noiseWhite, t, 0.14, {
          filterType: 'highpass', freqStart: 3200, freqEnd: 1200, q: 1.2, attack: 0.001, gainVal: 0.76, distort: true,
        });
        // 層2: バリバリと走る高圧電撃パルス列
        for (let i = 0; i < 5; i++) {
          this._sfxToneLayer(root, t + i * 0.055, {
            type: 'sawtooth', freqStart: (1800 - i * 180) * pitch, freqEnd: (240 + i * 40) * pitch, dur: 0.065, attack: 0.001, gainVal: 0.28,
          });
        }
        // 層3: 35ms後に遅れて轟く重低音の雷鳴ロール
        const s = this._sfxSubPunch(root, t + 0.035, 165 * pitch, 28 * pitch, 0.72, 0.92);
        this._trackVoiceEnd(s, 'sfx', 6);
        this._sfxNoiseLayer(root, this._noiseBrown, t + 0.04, dur, {
          filterType: 'lowpass', freqStart: 1350, freqEnd: 140, q: 1.8, attack: 0.02, gainVal: 0.88, distort: true,
        });
      },

      // --- 12. 風ブレス（烈風・旋回するカマイタチ＋空気の裂帛） ---
      breath_wind(t, { pitch, vol, pan }) {
        if (!this._canSpawnSfx(5)) return;
        this._duckBgm(0.68, 0.26, 0.36);
        const root = this._makeSfxRoot(vol * 1.06, pan, 0.44, 0.20);
        const dur = 0.95;
        // 層1: 空気圧の低音うねり
        const s = this._sfxSubPunch(root, t, 130 * pitch, 46 * pitch, 0.36, 0.52);
        this._trackVoiceEnd(s, 'sfx', 5);
        // 層2: 急峻な高Qレゾナント旋風（上がって落ちる竜巻感）
        this._sfxNoiseLayer(root, this._noisePink, t, dur * 0.55, {
          filterType: 'bandpass', freqStart: 420 * pitch, freqEnd: 2900 * pitch, q: 4.5, attack: 0.05, gainVal: 0.68,
        });
        this._sfxNoiseLayer(root, this._noiseWhite, t + 0.22, dur * 0.75, {
          filterType: 'bandpass', freqStart: 3200 * pitch, freqEnd: 650 * pitch, q: 3.8, attack: 0.04, gainVal: 0.56,
        });
        // 層3: 真空刃のヒュンッという口笛的倍音
        this._sfxToneLayer(root, t + 0.08, {
          type: 'sine', freqStart: 620 * pitch, freqEnd: 1850 * pitch, dur: 0.32, attack: 0.04, gainVal: 0.16,
        });
      },

      // --- 13. 光ブレス（聖鐘・神聖な倍音和音＋輝く光線ビーム） ---
      breath_light(t, { pitch, vol, pan }) {
        if (!this._canSpawnSfx(6)) return;
        this._duckBgm(0.58, 0.32, 0.46);
        const root = this._makeSfxRoot(vol * 1.08, pan, 0.58, 0.28);
        const dur = 1.08;
        // 層1: 聖なる衝撃の芯
        const s = this._sfxSubPunch(root, t, 180 * pitch, 65 * pitch, 0.35, 0.58);
        this._trackVoiceEnd(s, 'sfx', 6);
        // 層2: 聖鐘の倍音共鳴（F5基音＋2.76倍＋4.07倍）
        [698.46, 1046.5, 1396.91, 1927.7].forEach((f, idx) => {
          this._sfxToneLayer(root, t + idx * 0.025, {
            type: idx === 0 ? 'triangle' : 'sine',
            freqStart: f * pitch,
            freqEnd: f * pitch * 1.005,
            dur: dur - idx * 0.05,
            attack: 0.012,
            gainVal: 0.24 - idx * 0.035,
          });
        });
        // 層3: 光線のシマーノイズ
        this._sfxNoiseLayer(root, this._noiseWhite, t + 0.02, dur * 0.85, {
          filterType: 'bandpass', freqStart: 3800, freqEnd: 6200, q: 2.2, attack: 0.06, gainVal: 0.24,
        });
      },

      // --- 14. 闇ブレス（重低波動・重力歪み＋不協和サブドローン） ---
      breath_dark(t, { pitch, vol, pan }) {
        if (!this._canSpawnSfx(6)) return;
        this._duckBgm(0.50, 0.38, 0.50);
        const ctx = this.ctx;
        const root = this._makeSfxRoot(vol * 1.15, pan, 0.56, 0.26);
        const dur = 1.18;

        // 層1: 空間をねじ曲げる超重低音サブドローン（増4度うなり）
        const s = this._sfxSubPunch(root, t, 96 * pitch, 28 * pitch, 0.92, 0.90);
        this._trackVoiceEnd(s, 'sfx', 6);

        const drive = ctx.createWaveShaper();
        drive.curve = this._driveCurveHard;
        const lpf = ctx.createBiquadFilter();
        lpf.type = 'lowpass';
        lpf.Q.value = 3.6;
        lpf.frequency.setValueAtTime(160, t);
        lpf.frequency.exponentialRampToValueAtTime(1280, t + 0.32);
        lpf.frequency.exponentialRampToValueAtTime(140, t + dur);

        const dEnv = ctx.createGain();
        dEnv.gain.setValueAtTime(0.0001, t);
        dEnv.gain.linearRampToValueAtTime(0.38, t + 0.14);
        dEnv.gain.exponentialRampToValueAtTime(0.0001, t + dur);

        drive.connect(lpf);
        lpf.connect(dEnv);
        dEnv.connect(root);

        [73.42, 103.83, 155.56].forEach((f) => {
          const o = ctx.createOscillator();
          o.type = 'sawtooth';
          o.frequency.setValueAtTime(f * pitch, t);
          o.frequency.exponentialRampToValueAtTime(f * 0.72 * pitch, t + dur);
          o.connect(drive);
          o.start(t);
          o.stop(t + dur + 0.04);
        });

        // 層2: 虚無の吸い込みノイズ
        this._sfxNoiseLayer(root, this._noiseBrown, t, dur, {
          filterType: 'bandpass', freqStart: 220, freqEnd: 920, q: 2.5, attack: 0.18, gainVal: 0.58, distort: true,
        });
      },

      // --- 15. 奥義チャージ（エネルギー収束・劇的スウェル） ---
      ult_charge(t, { pitch, vol, pan }) {
        if (!this._canSpawnSfx(6)) return;
        this._duckBgm(0.42, 0.55, 0.45);
        const root = this._makeSfxRoot(vol * 1.12, pan, 0.54, 0.24);
        const dur = 1.05;
        // 層1: 地響きのようなエネルギー上昇ベース
        const s = this._sfxToneLayer(root, t, {
          type: 'sine', freqStart: 48 * pitch, freqEnd: 165 * pitch, dur, attack: 0.15, gainVal: 0.65,
        });
        this._trackVoiceEnd(s, 'sfx', 6);
        // 層2: 2本のデチューン上昇シンセ（覚醒のうねり）
        [-12, 12].forEach((det) => {
          this._sfxToneLayer(root, t, {
            wave: this._waves.brass || null,
            type: 'sawtooth',
            freqStart: 196 * pitch,
            freqEnd: 784 * pitch,
            dur,
            attack: 0.18,
            gainVal: 0.24,
            detune: det,
          });
        });
        // 層3: 収束するオーラ風圧スウィープ
        this._sfxNoiseLayer(root, this._noisePink, t, dur, {
          filterType: 'bandpass', freqStart: 360, freqEnd: 4800, q: 3.4, attack: 0.22, gainVal: 0.48,
        });
        // 層4: 頂点での閃光ベル
        this._sfxToneLayer(root, t + dur * 0.78, {
          type: 'sine', freqStart: 1567.98 * pitch, freqEnd: 2093 * pitch, dur: 0.34, attack: 0.01, gainVal: 0.28,
        });
      },

      // --- 16. 奥義インパクト（闘技場震撼・最大級の大爆発） ---
      ult_impact(t, { pitch, vol, pan }) {
        if (!this._canSpawnSfx(6)) return;
        this._duckBgm(0.35, 0.55, 0.65);
        const root = this._makeSfxRoot(vol * 1.25, pan, 0.62, 0.22);
        const dur = 1.45;
        // 層1: 圧倒的なサブベース衝撃波（2段爆発）
        const s = this._sfxSubPunch(root, t, 210 * pitch, 24 * pitch, 0.95, 1.00);
        this._trackVoiceEnd(s, 'sfx', 6);
        this._sfxSubPunch(root, t + 0.09, 130 * pitch, 22 * pitch, 0.85, 0.72);
        // 層2: 轟音の衝撃波ドライブノイズ
        this._sfxNoiseLayer(root, this._noiseBrown, t, dur, {
          filterType: 'lowpass', freqStart: 2800, freqEnd: 120, q: 1.5, attack: 0.002, gainVal: 0.95, distort: true,
        });
        // 層3: 砕け散る高域フラッシュ
        this._sfxNoiseLayer(root, this._noiseWhite, t, 0.42, {
          filterType: 'bandpass', freqStart: 4200, freqEnd: 720, q: 1.2, attack: 0.001, gainVal: 0.56,
        });
        // 層4: ドラマチックな金管オーケストラヒット的余韻
        [146.83, 220.0, 293.66].forEach((f) => {
          this._sfxToneLayer(root, t, {
            wave: this._waves.brass || null,
            type: 'sawtooth',
            freqStart: f * pitch,
            freqEnd: f * 0.92 * pitch,
            dur: 0.78,
            attack: 0.004,
            gainVal: 0.22,
          });
        });
      },

      // --- 17. ガード（堅牢な鱗＆結界の金属的防御音） ---
      guard(t, { pitch, vol, pan }) {
        if (!this._canSpawnSfx(4)) return;
        const root = this._makeSfxRoot(vol, pan, 0.34, 0.10);
        const s = this._sfxSubPunch(root, t, 170 * pitch, 72 * pitch, 0.18, 0.58);
        this._trackVoiceEnd(s, 'sfx', 4);
        // 硬質な鱗・盾の非整数倍音リング
        [520, 815, 1340].forEach((f, i) => {
          this._sfxToneLayer(root, t, {
            type: 'triangle', freqStart: f * pitch, freqEnd: f * 0.96 * pitch, dur: 0.32 - i * 0.05, attack: 0.002, gainVal: 0.24 - i * 0.04,
          });
        });
        this._sfxNoiseLayer(root, this._noiseWhite, t, 0.08, {
          filterType: 'bandpass', freqStart: 3600, freqEnd: 1600, q: 2.2, attack: 0.001, gainVal: 0.32,
        });
      },

      // --- 18. 回復（温かく澄んだハープ上昇アルペジオ＆シマー） ---
      heal(t, { pitch, vol, pan }) {
        if (!this._canSpawnSfx(5)) return;
        const root = this._makeSfxRoot(vol, pan, 0.52, 0.26);
        const notes = ['C5', 'E5', 'G5', 'B5', 'D6'];
        notes.forEach((n, idx) => {
          const f = noteToFreq(n) * pitch;
          const osc = this._sfxToneLayer(root, t + idx * 0.065, {
            wave: this._waves.harp || null,
            type: 'sine',
            freqStart: f,
            freqEnd: f * 1.004,
            dur: 0.45,
            attack: 0.008,
            gainVal: 0.24,
          });
          if (idx === 0) this._trackVoiceEnd(osc, 'sfx', 5);
        });
        this._sfxNoiseLayer(root, this._noiseWhite, t + 0.05, 0.55, {
          filterType: 'bandpass', freqStart: 4200, freqEnd: 6800, q: 3.0, attack: 0.12, gainVal: 0.12,
        });
      },

      // --- 19. 特訓大成功（晴れやかな上昇ファンファーレ＋きらめき） ---
      train_great(t, { pitch, vol, pan }) {
        if (!this._canSpawnSfx(6)) return;
        this._duckBgm(0.65, 0.25, 0.35);
        const root = this._makeSfxRoot(vol * 1.08, pan, 0.46, 0.20);
        const seq = [
          { n: 'G4', dt: 0.00, d: 0.14 },
          { n: 'B4', dt: 0.08, d: 0.14 },
          { n: 'D5', dt: 0.16, d: 0.16 },
          { n: 'G5', dt: 0.25, d: 0.52 },
        ];
        seq.forEach((item, idx) => {
          const f = noteToFreq(item.n) * pitch;
          const osc = this._sfxToneLayer(root, t + item.dt, {
            wave: this._waves.brass || null,
            type: 'triangle',
            freqStart: f,
            freqEnd: f,
            dur: item.d,
            attack: 0.008,
            gainVal: idx === 3 ? 0.32 : 0.24,
          });
          if (idx === 0) this._trackVoiceEnd(osc, 'sfx', 6);
        });
        // 最後のG5に和音きらめき＆低音支え
        this._sfxSubPunch(root, t + 0.25, 196 * pitch, 98 * pitch, 0.26, 0.44);
        ['B5', 'D6'].forEach((n, i) => {
          this._sfxToneLayer(root, t + 0.27 + i * 0.03, {
            type: 'sine', freqStart: noteToFreq(n) * pitch, freqEnd: noteToFreq(n) * pitch, dur: 0.48, attack: 0.006, gainVal: 0.18,
          });
        });
      },

      // --- 20. 特訓失敗（ズッコケつつ次へ切り替えられるユーモラスな下降音） ---
      train_fail(t, { pitch, vol, pan }) {
        if (!this._canSpawnSfx(4)) return;
        const root = this._makeSfxRoot(vol, pan, 0.28, 0.06);
        const s = this._sfxSubPunch(root, t, 140 * pitch, 55 * pitch, 0.26, 0.52);
        this._trackVoiceEnd(s, 'sfx', 4);
        // 下降するブラス＆ウッドブロック風
        this._sfxToneLayer(root, t, {
          wave: this._waves.brass || null,
          type: 'sawtooth',
          freqStart: 293.66 * pitch,
          freqEnd: 246.94 * pitch,
          dur: 0.22,
          attack: 0.01,
          gainVal: 0.24,
        });
        this._sfxToneLayer(root, t + 0.18, {
          wave: this._waves.brass || null,
          type: 'sawtooth',
          freqStart: 233.08 * pitch,
          freqEnd: 174.61 * pitch,
          dur: 0.36,
          attack: 0.01,
          gainVal: 0.26,
        });
      },

      // --- 21. KO（劇的な決着・巨体崩落＋闘技場轟音） ---
      ko(t, { pitch, vol, pan }) {
        if (!this._canSpawnSfx(6)) return;
        this._duckBgm(0.32, 0.70, 0.75);
        const root = this._makeSfxRoot(vol * 1.22, pan, 0.60, 0.20);
        // 層1: 決着の重い一撃
        const s = this._sfxSubPunch(root, t, 185 * pitch, 24 * pitch, 0.85, 0.98);
        this._trackVoiceEnd(s, 'sfx', 6);
        // 層2: 巨体が崩れ落ちる地響き
        this._sfxSubPunch(root, t + 0.26, 95 * pitch, 26 * pitch, 0.78, 0.78);
        this._sfxNoiseLayer(root, this._noiseBrown, t, 1.15, {
          filterType: 'lowpass', freqStart: 1600, freqEnd: 110, q: 1.4, attack: 0.004, gainVal: 0.84, distort: true,
        });
        // 層3: 決着ゴング的金属響き
        [220, 311.13, 466.16].forEach((f, i) => {
          this._sfxToneLayer(root, t, {
            type: 'triangle', freqStart: f * pitch, freqEnd: f * 0.94 * pitch, dur: 1.05 - i * 0.12, attack: 0.003, gainVal: 0.22 - i * 0.04,
          });
        });
      },

      // --- 22. 勝利決定ジングルSE ---
      victory(t, { pitch, vol, pan }) {
        if (!this._canSpawnSfx(6)) return;
        this._duckBgm(0.45, 0.50, 0.55);
        const root = this._makeSfxRoot(vol * 1.12, pan, 0.55, 0.24);
        const notes = [
          { n: 'F4', dt: 0.00, d: 0.15 },
          { n: 'A4', dt: 0.11, d: 0.15 },
          { n: 'C5', dt: 0.22, d: 0.15 },
          { n: 'F5', dt: 0.34, d: 0.78 },
        ];
        notes.forEach((item, idx) => {
          const f = noteToFreq(item.n) * pitch;
          const osc = this._sfxToneLayer(root, t + item.dt, {
            wave: this._waves.brass || null,
            type: 'sawtooth',
            freqStart: f,
            freqEnd: f,
            dur: item.d,
            attack: 0.012,
            gainVal: idx === 3 ? 0.32 : 0.24,
          });
          if (idx === 0) this._trackVoiceEnd(osc, 'sfx', 6);
        });
        // 決めのメジャー和音＋ティンパニ
        this._sfxSubPunch(root, t + 0.34, 174.61 * pitch, 87.31 * pitch, 0.45, 0.56);
        ['A5', 'C6'].forEach((n, i) => {
          this._sfxToneLayer(root, t + 0.35 + i * 0.025, {
            type: 'sine', freqStart: noteToFreq(n) * pitch, freqEnd: noteToFreq(n) * pitch, dur: 0.72, attack: 0.01, gainVal: 0.20,
          });
        });
      },

      // --- 23. UIクリック（石板・紋章を軽く叩く上質な手応え） ---
      ui_click(t, { pitch, vol, pan }) {
        if (!this._canSpawnSfx(3)) return;
        const root = this._makeSfxRoot(vol * 0.78, pan, 0.16, 0);
        const s = this._sfxSubPunch(root, t, 320 * pitch, 140 * pitch, 0.045, 0.32);
        this._trackVoiceEnd(s, 'sfx', 3);
        this._sfxToneLayer(root, t, {
          type: 'triangle', freqStart: 920 * pitch, freqEnd: 1240 * pitch, dur: 0.055, attack: 0.002, gainVal: 0.24,
        });
        this._sfxNoiseLayer(root, this._noiseWhite, t, 0.022, {
          filterType: 'bandpass', freqStart: 3800, freqEnd: 2600, q: 2.0, attack: 0.001, gainVal: 0.18,
        });
      },

      // --- 24. UI決定（気持ちよく響く2音和音＋硬質アタック） ---
      ui_confirm(t, { pitch, vol, pan }) {
        if (!this._canSpawnSfx(4)) return;
        const root = this._makeSfxRoot(vol * 0.88, pan, 0.28, 0.08);
        const s = this._sfxSubPunch(root, t, 260 * pitch, 120 * pitch, 0.08, 0.36);
        this._trackVoiceEnd(s, 'sfx', 4);
        this._sfxToneLayer(root, t, {
          wave: this._waves.harp || null,
          type: 'triangle',
          freqStart: 659.25 * pitch,
          freqEnd: 659.25 * pitch,
          dur: 0.14,
          attack: 0.003,
          gainVal: 0.26,
        });
        this._sfxToneLayer(root, t + 0.055, {
          wave: this._waves.harp || null,
          type: 'sine',
          freqStart: 987.77 * pitch,
          freqEnd: 987.77 * pitch,
          dur: 0.26,
          attack: 0.004,
          gainVal: 0.28,
        });
        this._sfxToneLayer(root, t + 0.055, {
          type: 'sine',
          freqStart: 1318.51 * pitch,
          freqEnd: 1318.51 * pitch,
          dur: 0.22,
          attack: 0.004,
          gainVal: 0.14,
        });
      },

      // --- 25. UIキャンセル（角のない落ち着いた下降2音） ---
      ui_cancel(t, { pitch, vol, pan }) {
        if (!this._canSpawnSfx(3)) return;
        const root = this._makeSfxRoot(vol * 0.78, pan, 0.20, 0);
        const s = this._sfxToneLayer(root, t, {
          type: 'triangle', freqStart: 523.25 * pitch, freqEnd: 493.88 * pitch, dur: 0.09, attack: 0.003, gainVal: 0.24,
        });
        this._trackVoiceEnd(s, 'sfx', 3);
        this._sfxToneLayer(root, t + 0.06, {
          type: 'triangle', freqStart: 392.0 * pitch, freqEnd: 349.23 * pitch, dur: 0.14, attack: 0.004, gainVal: 0.22,
        });
      },

      // --- 26. UIファンファーレ（解放・殿堂入り・ランクアップの華やかな祝砲） ---
      ui_fanfare(t, { pitch, vol, pan }) {
        if (!this._canSpawnSfx(6)) return;
        this._duckBgm(0.55, 0.40, 0.45);
        const root = this._makeSfxRoot(vol * 1.10, pan, 0.52, 0.24);
        const fanfare = [
          { n: 'C5', dt: 0.00, d: 0.11 },
          { n: 'E5', dt: 0.09, d: 0.11 },
          { n: 'G5', dt: 0.18, d: 0.11 },
          { n: 'C6', dt: 0.28, d: 0.68 },
        ];
        fanfare.forEach((item, idx) => {
          const f = noteToFreq(item.n) * pitch;
          const osc = this._sfxToneLayer(root, t + item.dt, {
            wave: this._waves.brass || null,
            type: 'triangle',
            freqStart: f,
            freqEnd: f,
            dur: item.d,
            attack: 0.008,
            gainVal: idx === 3 ? 0.30 : 0.22,
          });
          if (idx === 0) this._trackVoiceEnd(osc, 'sfx', 6);
        });
        this._sfxSubPunch(root, t + 0.28, 196 * pitch, 130.81 * pitch, 0.36, 0.48);
        ['E6', 'G6'].forEach((n, i) => {
          this._sfxToneLayer(root, t + 0.30 + i * 0.03, {
            type: 'sine', freqStart: noteToFreq(n) * pitch, freqEnd: noteToFreq(n) * pitch, dur: 0.58, attack: 0.006, gainVal: 0.16,
          });
        });
      },
    };
  }
}
