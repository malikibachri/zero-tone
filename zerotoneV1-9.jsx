import React, { useState, useRef } from 'react';
import {
  AlertCircle,
  Copy,
  Check,
  Sparkles,
  RotateCcw,
  LoaderCircle,
  Download,
  Image as ImageIcon,
  XCircle,
  RefreshCw,
  X,
  Film, // Untuk Cues
  Music, // Untuk Cues
  Lightbulb, // Untuk Hook
  Youtube, // Untuk Metadata
  ChevronDown, // Untuk dropdown
  Mic, // BARU: Untuk Naskah
  Volume2, // BARU: Untuk TTS
  Play, // BARU: Untuk TTS
  Loader2, // BARU: Untuk loading TTS
} from 'lucide-react';

// Lingkungan eksekusi akan secara otomatis menyediakan kunci API saat pemanggilan 'fetch' dilakukan.
const apiKey = "";

/**
 * Helper function untuk melakukan fetch dengan mekanisme coba ulang (retry) dan exponential backoff.
 * Ini membuat aplikasi lebih tangguh terhadap error jaringan sementara atau rate limit dari API.
 * @param {string} url - URL endpoint API.
 * @param {object} options - Opsi untuk request fetch (method, headers, body).
 * @param {number} maxRetries - Jumlah maksimum percobaan ulang.
 * @returns {Promise<Response>} - Promise yang akan resolve dengan objek Response jika berhasil.
 */
const fetchWithRetry = async (url, options, maxRetries = 5) => {
// ... (Kode fetchWithRetry tidak berubah, potong untuk keringkasan) ...
  let attempt = 0;
  while (attempt < maxRetries) {
    try {
      const response = await fetch(url, options);
      // Coba ulang jika terjadi rate limit (429) atau error server (5xx)
      if (response.status === 429 || response.status >= 500) {
        throw new Error(`API Error with status: ${response.status}`);
      }
      return response; // Berhasil, kembalikan response
    } catch (error) {
      attempt++;
      if (attempt >= maxRetries) {
        // Jika sudah mencapai batas maksimum, lempar error terakhir
        throw error;
      }
      // Hitung waktu tunda dengan exponential backoff + jitter untuk menghindari lonjakan request
      const delay = Math.pow(2, attempt) * 100 + Math.random() * 100;
      console.log(`Attempt ${attempt} failed for ${url}. Retrying in ${delay.toFixed(0)}ms...`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  // Baris ini seharusnya tidak akan pernah tercapai, tapi untuk keamanan
  throw new Error("Gagal melakukan request setelah beberapa kali percobaan.");
};

/**
 * Utility function to shuffle an array (Fisher-Yates shuffle)
 * @param {Array<any>} array - The array to shuffle
 * @returns {Array<any>} - A new shuffled array
 */
const shuffleArray = (array) => {
// ... (Kode shuffleArray tidak berubah, potong untuk keringkasan) ...
  let newArr = [...array]; // Salin array agar tidak merubah aslinya
  for (let i = newArr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [newArr[i], newArr[j]] = [newArr[j], newArr[i]];
  }
  return newArr;
};


// --- START: FUNGSI HELPER BARU UNTUK TTS ---

/**
 * Mengonversi string Base64 ke ArrayBuffer.
 * @param {string} base64 - String base64 data audio.
 * @returns {ArrayBuffer} - ArrayBuffer dari data audio.
 */
const base64ToArrayBuffer = (base64) => {
  const binaryString = window.atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
};

/**
 * Mengonversi data audio PCM mentah ke format WAV Blob.
 * @param {Int16Array} pcmData - Data audio PCM 16-bit.
 * @param {number} sampleRate - Sample rate (misal: 24000).
 * @returns {Blob} - Blob audio dalam format WAV.
 */
const pcmToWav = (pcmData, sampleRate) => {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);
  const dataSize = pcmData.length * (bitsPerSample / 8);
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  // RIFF header
  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, 'WAVE');

  // fmt chunk
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // Audio format (1 = PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);

  // data chunk
  writeString(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  // Write PCM data
  let offset = 44;
  for (let i = 0; i < pcmData.length; i++, offset += 2) {
    view.setInt16(offset, pcmData[i], true);
  }

  return new Blob([view], { type: 'audio/wav' });
};

/** Helper untuk pcmToWav */
const writeString = (view, offset, string) => {
  for (let i = 0; i < string.length; i++) {
    view.setUint8(offset + i, string.charCodeAt(i));
  }
};

// --- END: FUNGSI HELPER BARU UNTUK TTS ---


// Komponen utama aplikasi
const ZeroTone = () => {
  // Definisi state awal untuk form
  const initialFormData = {
    scene: '',
    imageType: 'tinyMiniature',
    lightingStyle: 'Cahaya Studio (Netral)',
    lensType: '100mm Macro (Detail)',
    depthOfField: 'Dangkal (Latar Belakang Blur)',
    lensFlare: 'Ada',
    sequenceCount: 4, // Ini tetap 4, tapi tidak ada UI-nya
    aspectRatio: '9:16',
  };

  // State untuk menyimpan data form
  const [formData, setFormData] = useState(initialFormData);
  // State untuk menyimpan gambar yang dihasilkan
  const [generatedImages, setGeneratedImages] = useState([]);
  // State untuk loading global
  const [isLoading, setIsLoading] = useState(false);
  // State untuk menyimpan pesan error global
  const [error, setError] = useState(null);
  // State untuk melacak status "Tersalin"
  const [copiedStates, setCopiedStates] = useState({});

  // --- START: State Modal ---
  const [isChangelogVisible, setIsChangelogVisible] = useState(false);
  const [editingImage, setEditingImage] = useState(null);
  const [customPrompt, setCustomPrompt] = useState('');
  const [isRegenerating, setIsRegenerating] = useState(false);
  // --- END: State Modal ---
  
  // --- START: State Metadata YouTube ---
  const [youtubeMetadata, setYoutubeMetadata] = useState(null);
  const [activeLangTab, setActiveLangTab] = useState('en');
  const [isGeneratingMetadata, setIsGeneratingMetadata] = useState(false);
  const [metadataError, setMetadataError] = useState(null);
  const [sharpenedHooks, setSharpenedHooks] = useState([]);
  const [isSharpeningHook, setIsSharpeningHook] = useState(false);
  const [sharpenHookError, setSharpenHookError] = useState(null);
  // --- END: State Metadata YouTube ---
  
  // --- START: State "Generate More" ---
  const [isGeneratingMore, setIsGeneratingMore] = useState(false);
  const [lastGenerationParams, setLastGenerationParams] = useState(null);
  // --- END: State "Generate More" ---
  
  // --- START: State Mode Cerita (BARU V1.9) ---
  const [sequenceMode, setSequenceMode] = useState('statis'); // 'statis' atau 'cerita'
  const [storyBeats, setStoryBeats] = useState([]); // Array of { id, en }
  const [isGeneratingStory, setIsGeneratingStory] = useState(false);
  const [storyError, setStoryError] = useState(null);
  const [activeStoryLangTab, setActiveStoryLangTab] = useState('id'); // Tab Naskah
  // --- END: State Mode Cerita ---
  
  // --- START: State Ide Topik (Statis) ---
  // (State ini sekarang hanya digunakan untuk Mode Statis)
  const [topicIdea, setTopicIdea] = useState(null); // {id: <json_obj>, en: <json_obj>}
  const [activeTopicLangTab, setActiveTopicLangTab] = useState('en');
  const [isGeneratingTopic, setIsGeneratingTopic] = useState(false);
  const [topicError, setTopicError] = useState(null);
  // --- END: State Ide Topik ---

  // --- START: State TTS (BARU V1.9) ---
  const [ttsVoice, setTtsVoice] = useState('Kore'); // 'Kore' (Pria), 'Puck' (Wanita)
  const [isGeneratingTTS, setIsGeneratingTTS] = useState(false);
  const [ttsAudioUrl, setTtsAudioUrl] = useState(null);
  const [ttsError, setTtsError] = useState(null);
  // --- END: State TTS ---

  // Data Changelog
  const changelog = [
    // ... (Data changelog V1.0 - V1.7 dipotong untuk keringkasan) ...
    { version: "V1.0", features: ["Rilis awal 'Zero Tone' image sequence generator."] },
  ];
  changelog.unshift({
    version: "V1.8", features: [
        "Logika Angle Dirombak: Deskripsi 8 angle diubah total menjadi instruksi sinematografi (misal: 'True Top-Down', 'Character POV', 'Extreme Macro') untuk *memaksa* variasi komposisi yang drastis, sesuai hasil diskusi."
    ]
  });
  // TAMBAHKAN V1.9 (BARU)
  changelog.unshift({
    version: "V1.9", features: [
        "Mode Cerita: Menambahkan 'Mode Statis (Variasi Angle)' dan 'Mode Cerita (Progresi Cerita)'.",
        "Naskah & TTS: Mode Cerita otomatis membuat naskah 4-langkah dan dapat diubah menjadi audio (TTS).",
        "Rombak Total Prompt: Struktur prompt gambar V1.9 baru diimplementasikan (sesuai diskusi) untuk kualitas dan variasi maksimal.",
        "Angle Sinematografi: Angle diperluas menjadi 12, termasuk 'POV Shot', 'Over-the-Shoulder', 'High Angle', dan 'Telephoto Shot'.",
        "Tombol 'Lanjutkan Cerita': Tombol 'Generate 4 More' kini menjadi 'Lanjutkan Cerita' di Mode Cerita.",
    ]
  });
  const currentVersion = changelog[0].version;

  // Pilihan untuk dropdown
  const lightingOptions = [ 'Cahaya Matahari Alami (Hangat)', 'Cahaya Studio (Netral)', 'Cahaya Bulan (Misterius)', 'Neon (Cyberpunk)' ];
  const lensOptions = [ '50mm Macro (Standar)', '100mm Macro (Detail)', '35mm Wide (Luas)', '200mm Telephoto (Kompresi)' ]; // DIUBAH V1.9
  const dofOptions = [ 'Sangat Dangkal (Bokeh Ekstrem)', 'Dangkal (Latar Belakang Blur)', 'Dalam (Semua Fokus)' ];

  // --- START: DEFINISI ANGLE V1.9 (BARU & DIPERLUAS) ---
  const angleVariations = [
      'wide-angle shot', 'medium shot', 'close-up shot', 'extreme close-up',
      'eye-level shot', 'pov shot', 'over-the-shoulder shot', 'worm\'s-eye view',
      'high angle shot', 'overhead shot', 'telephoto shot', 'dutch angle'
  ];
  
  // Definisi sinematografi V1.9 yang "memaksa"
  const angleDefinitions = {
    'wide-angle shot': 'ESTABLISHING WIDE SHOT: A very wide view showing the *entire* miniature scene and its *full* real-world environment (e.g., the whole keyboard, the full toples). This shot establishes the location and scale.',
    'medium shot': 'MEDIUM SHOT (INTERACTION): Frames the character from the waist-up (or equivalent). This shot is perfect for showing the character interacting with an object or another character. Balances character and action.',
    'close-up shot': 'CLOSE-UP SHOT: Tightly framed on the character\'s face or a specific object. The background should be very blurry (bokeh). This shot emphasizes emotion or fine detail.',
    'extreme close-up': 'EXTREME MACRO SHOT: Ultra-tight focus on a *tiny detail* (e.g., a character\'s hand, a single grain of sugar, the texture of a keycap). The main subject or environment must be so large that it is *out of frame* or just a blurry shape.',
    'eye-level shot': 'NEUTRAL EYE-LEVEL SHOT: The camera is positioned at the same height as the miniature character\'s eyes. This creates a natural, relatable perspective, as if we are observing them directly.',
    'pov shot': 'FIRST-PERSON POV SHOT: The camera is placed *exactly* at the eye-level of one of the miniature characters, simulating what they see. The perspective must feel natural, immersive, and personal — as if the viewer is inside the scene, experiencing it firsthand. Foreground elements (like a tiny hand) might be visible at the edge of the frame.',
    'over-the-shoulder shot': 'OVER-THE-SHOULDER SHOT (THIRD PERSON): The camera is placed just behind the shoulder of a miniature character, looking at what they are looking at. This connects the viewer to the character while showing the scene from their perspective.',
    'worm\'s-eye view': 'WORM\'S-EYE VIEW (LOW ANGLE): Extreme low-angle shot captured from ground level, looking slightly upward toward the miniature subjects. The camera is positioned near the surface, emphasizing towering scale and depth. Foreground textures appear large and dramatic.',
    'high angle shot': 'HIGH ANGLE SHOT (CRANE SHOT): The camera is positioned high (e.g., 45 degrees), looking *down* on the scene. This is *not* 90 degrees. It makes the subject feel small and vulnerable, showing the layout of the immediate area.',
    'overhead shot': 'OVERHEAD SHOT (90° TOP-DOWN): Perfectly orthographic top-down view (90° camera angle), no tilt, no horizon, no perspective distortion. Captured like a product photography top-down diagram, viewed from directly above. The entire scene must appear flat.',
    'telephoto shot': 'TELEPHOTO SHOT (COMPRESSED): Uses a long lens (e.g., 200mm) from a distance. This compresses the foreground and background, making them appear closer together. Creates a flat, layered, and often voyeuristic look.',
    'dutch angle': 'DYNAMIC DUTCH ANGLE: The camera is tilted 15-30 degrees. This shot creates a sense of unease, action, or dynamic movement. The horizon must be diagonal.'
  };
  // --- END: DEFINISI ANGLE V1.9 ---


  // Fungsi untuk mereset form dan hasil
  const handleReset = () => {
    setFormData(initialFormData);
    setGeneratedImages([]);
    setError(null);
    setCopiedStates({});
    // Reset state YouTube
    setYoutubeMetadata(null);
    setIsGeneratingMetadata(false);
    setMetadataError(null);
    setSharpenedHooks([]);
    setIsSharpeningHook(false);
    setSharpenHookError(null);
    setActiveLangTab('en');
    // Reset state Ide Topik (Statis)
    setTopicIdea(null);
    setIsGeneratingTopic(false);
    setTopicError(null);
    setActiveTopicLangTab('en');
    // Reset state Generate More
    setIsGeneratingMore(false);
    setLastGenerationParams(null);
    // Reset state Mode Cerita (BARU V1.9)
    setSequenceMode('statis');
    setStoryBeats([]);
    setIsGeneratingStory(false);
    setStoryError(null);
    setActiveStoryLangTab('id');
    // Reset state TTS (BARU V1.9)
    setTtsVoice('Kore');
    setIsGeneratingTTS(false);
    setTtsAudioUrl(null);
    setTtsError(null);
  };

  /**
   * Fungsi BARU (V1.9) untuk membuat prompt gambar berdasarkan template V1.9
   * @param {object} data - State formData saat ini (untuk data teknis)
   * @param {number} sequenceNum - Nomor urutan gambar (misal: 1, 2, 3...)
   * @param {object} concept - Objek konsep (dari generateTopicIdea atau generateStoryBeats)
   * @param {string} angle - Nama angle (kunci dari angleDefinitions)
   * @param {string} - String prompt yang lengkap
   */
  const buildImagePrompt = (data, sequenceNum, concept, angle) => {
    const { scene, lightingStyle, lensType, depthOfField, lensFlare } = data; // 'scene' disini sudah BHS INGGRIS

    // 1. Terjemahkan pilihan form menjadi klausa teknis
    const lightingClause = {
      'Cahaya Matahari Alami (Hangat)': 'warm natural sunlight with golden tones',
      'Cahaya Studio (Netral)': 'bright neutral studio lighting',
      'Cahaya Bulan (Misterius)': 'mysterious moonlight, cool tones',
      'Neon (Cyberpunk)': 'vibrant neon cyberpunk lighting',
    }[lightingStyle] || 'natural lighting';

    const lensClause = {
      '50mm Macro (Standar)': 'captured with a 50mm macro lens',
      '100mm Macro (Detail)': 'captured with a 100mm macro lens, extreme detail',
      '35mm Wide (Luas)': 'captured with a 35mm wide-angle lens, wider perspective',
      '200mm Telephoto (Kompresi)': 'captured with a 200mm telephoto lens, background compression' // BARU V1.9
    }[lensType] || 'captured with a 100mm macro lens';

    const dofClause = {
      'Sangat Dangkal (Bokeh Ekstrem)': 'Ultra shallow depth of field, soft bokeh background',
      'Dangkal (Latar Belakang Blur)': 'shallow depth of field, blurred background',
      'Dalam (Semua Fokus)': 'deep depth of field, entire scene in focus',
    }[depthOfField] || 'shallow depth of field, blurred background';

    const flareClause = lensFlare === 'Ada' ? 'studio-grade lens flare' : 'no lens flare';

    // 2. Ambil definisi angle V1.9 yang "memaksa"
    const angleInstruction = angleDefinitions[angle] || `Camera Angle: ${angle}`;

    // 3. Ambil data dari objek konsep
    // Gunakan fallback jika objek konsep tidak lengkap
    const conceptData = {
        creative_concept: "A tiny, detailed character interacting with an oversized real-world environment.",
        characters: "A miniature character.",
        scene_details: "A photorealistic macro scene with extreme scale difference.",
        color_palette_lighting: "Cinematic lighting with realistic shadows.",
        ...concept // Timpa dengan data asli jika ada
    };

    // 4. Bangun prompt sesuai template V1.9
    const prompt = `
A hyper-realistic macro photo of a miniature scene.

${angleInstruction}

Scene Description:
${scene} (This is shot ${sequenceNum} of a sequence).
${conceptData.story_beat ? `\nStory Beat: ${conceptData.story_beat}` : ''}

Creative Concept:
${conceptData.creative_concept}

Characters:
${conceptData.characters}

Scene Details:
${conceptData.scene_details}

Color Palette & Lighting:
${conceptData.color_palette_lighting}

Core Style:
Tiny, highly detailed characters and objects interacting with oversized real-world elements. Maintain photorealistic cinematic macro aesthetic.

Technical Details:
${dofClause}, ${lightingClause}, ${flareClause}, ultra-sharp texture, realistic shadows and reflections, 8K resolution, cinematic lighting, volumetric light rays, photorealistic materials, ${lensClause}, professional composition.

IMPORTANT:
Always maintain the ${angle} camera perspective and projection defined in the CAMERA ANGLE SECTION.
    `.trim().replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n');

    return prompt;
  };

  
  /**
   * Fungsi untuk generate arahan editing & sfx
   * @param {string} sceneDescription - Deskripsi adegan (bisa 'story_beat')
   * @returns {Promise<object>} - Promise berisi { editing_cue, sfx_cue }
   */
  const generateDirectorCues = async (sceneDescription) => {
  // ... (Kode generateDirectorCues tidak berubah, potong untuk keringkasan) ...
    const prompt = `You are a video director. Based on the following scene description, provide a brief editing cue and a sound effect (SFX) suggestion. Return ONLY a valid JSON object with keys "editing_cue" and "sfx_cue".

Scene: "${sceneDescription}"

Example Output:
{
  "editing_cue": "Slow zoom in on the main character",
  "sfx_cue": "Tiny footsteps and ambient wind"
}`;

    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-05-20:generateContent?key=${apiKey}`;
    const payload = { 
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json" } 
    };

    try {
      const response = await fetchWithRetry(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      if (!response.ok) throw new Error("Gagal mengambil cues.");
      const result = await response.json();
      const jsonText = result.candidates?.[0]?.content?.parts?.[0]?.text;
      if (jsonText && jsonText.trim() !== '') {
        return JSON.parse(jsonText);
      }
      return { editing_cue: "N/A", sfx_cue: "N/A" };
    } catch (e) {
      console.error("Gagal generate cues:", e);
      return { editing_cue: "Gagal generate", sfx_cue: "Gagal generate" };
    }
  };

  /**
   * Fungsi untuk menerjemahkan teks ke Bahasa Inggris
   * @param {string} text - Teks dalam Bahasa Indonesia
   * @returns {Promise<string>} - Teks yang sudah diterjemahkan
   */
  const translateToEnglish = async (text) => {
  // ... (Kode translateToEnglish tidak berubah, potong untuk keringkasan) ...
    const prompt = `Translate the following Indonesian text to English. Return ONLY the translated string, with no preamble, explanations, or quotation marks.\n\nText: "${text}"`;
    
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-05-20:generateContent?key=${apiKey}`;
    const payload = { 
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
          temperature: 0.1, // Suhu rendah untuk terjemahan yang lebih literal
      }
    };

    try {
      const response = await fetchWithRetry(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      if (!response.ok) throw new Error("Translation API failed");
      const result = await response.json();
      const translatedText = result.candidates?.[0]?.content?.parts?.[0]?.text.trim();
      
      if (!translatedText) {
          console.warn("Terjemahan kosong, menggunakan teks asli.");
          return text; // Fallback ke teks asli jika terjemahan gagal
      }
      
      return translatedText;
    } catch (e) {
      console.error("Gagal menerjemahkan:", e);
      throw new Error("Gagal menerjemahkan adegan.");
    }
  };

  /**
   * Fungsi untuk memanggil API dan menghasilkan satu gambar
   * @param {string} imagePrompt - String prompt yang sudah lengkap
   * @param {string} ratio - Rasio aspek (misal: "1:1")
   * @returns {object} - Objek berisi { url } jika berhasil
   * @throws {Error} - Melempar error jika gagal
   */
  const generateSingleImage = async (imagePrompt, ratio) => {
  // ... (Kode generateSingleImage tidak berubah, potong untuk keringkasan) ...
    const imageApiUrl = `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${apiKey}`;
    const imagePayload = { 
      instances: [{ prompt: imagePrompt }], 
      parameters: { sampleCount: 1, aspectRatio: ratio } 
    };
    
    const imageResponse = await fetchWithRetry(imageApiUrl, { 
      method: 'POST', 
      headers: { 'Content-Type': 'application/json' }, 
      body: JSON.stringify(imagePayload) 
    });
    
    const res = await imageResponse.json();

    if (imageResponse.ok && res.predictions && res.predictions[0]?.bytesBase64Encoded) {
      return { url: `data:image/png;base64,${res.predictions[0].bytesBase64Encoded}` };
    } else {
      throw new Error(res.error?.message || "Gagal memproses gambar. Respons API tidak valid.");
    }
  };


  // --- START: FUNGSI YOUTUBE & HOOK ---

  /**
   * Fungsi untuk generate metadata YouTube
   */
  const generateYoutubeMetadata = async (indonesianScene, englishScene) => {
  // ... (Kode generateYoutubeMetadata tidak berubah, potong untuk keringkasan) ...
    setIsGeneratingMetadata(true);
    setMetadataError(null);
    setYoutubeMetadata(null); // Reset
    setActiveLangTab('en'); // DIUBAH: Default ke tab EN

    const schema = {
      type: "OBJECT",
      properties: {
        "titles": { "type": "ARRAY", "items": { "type": "STRING" } },
        "description": { "type": "STRING" },
        "tags": { "type": "ARRAY", "items": { "type": "STRING" } },
        "hashtags": { "type": "ARRAY", "items": { "type": "STRING" } }
      }
    };

    const idPrompt = `Anda ahli SEO YouTube. Buatkan metadata untuk YouTube Shorts. Semua output WAJIB dalam Bahasa Indonesia & format JSON valid. Topik/Adegan: "${indonesianScene}"`;
    const enPrompt = `You are a YouTube SEO expert. Create metadata for a YouTube Short. All output MUST be in English & valid JSON format. Topic/Scene: "${englishScene}"`;
    
    const idPayload = { contents: [{ parts: [{ text: idPrompt }] }], generationConfig: { responseMimeType: "application/json", responseSchema: schema } };
    const enPayload = { contents: [{ parts: [{ text: enPrompt }] }], generationConfig: { responseMimeType: "application/json", responseSchema: schema } };
    
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-05-20:generateContent?key=${apiKey}`;
    
    let parsedIdData = null;
    let parsedEnData = null;

    try {
      // Gunakan Promise.allSettled agar jika satu gagal, yang lain tetap jalan
      const results = await Promise.allSettled([
        fetchWithRetry(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(idPayload) }),
        fetchWithRetry(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(enPayload) })
      ]);

      // Proses hasil Indonesia
      if (results[0].status === 'fulfilled' && results[0].value.ok) {
        const idRes = await results[0].value.json();
        const idJsonText = idRes.candidates?.[0]?.content?.parts?.[0]?.text;
        if (idJsonText && idJsonText.trim() !== '') {
          parsedIdData = JSON.parse(idJsonText);
        }
      } else {
        console.error("Gagal mengambil metadata ID:", results[0].reason || "API request failed");
      }

      // Proses hasil English
      if (results[1].status === 'fulfilled' && results[1].value.ok) {
        const enRes = await results[1].value.json();
        const enJsonText = enRes.candidates?.[0]?.content?.parts?.[0]?.text;
        if (enJsonText && enJsonText.trim() !== '') {
          parsedEnData = JSON.parse(enJsonText);
        }
      } else {
        console.error("Gagal mengambil metadata EN:", results[1].reason || "API request failed");
      }
      
      if (!parsedIdData && !parsedEnData) {
          throw new Error("Gagal mendapatkan semua metadata dari AI.");
      }
      
      setYoutubeMetadata({ id: parsedIdData, en: parsedEnData });

    } catch (e) {
      setMetadataError(`Gagal memproses metadata: ${e.message}`);
    } finally {
      setIsGeneratingMetadata(false);
    }
  };

  /**
   * Fungsi untuk menajamkan hook (deskripsi adegan)
   */
  const handleSharpenHook = async (sceneDescription, language) => {
  // ... (Kode handleSharpenHook tidak berubah, potong untuk keringkasan) ...
    if (!sceneDescription) {
        setSharpenHookError("Deskripsi adegan tidak boleh kosong.");
        return;
    }
    setIsSharpeningHook(true); setSharpenHookError(null); setSharpenedHooks([]);
    const prompt = `Anda adalah seorang ahli copywriting untuk media sosial. Tugas Anda adalah menulis ulang 'hook' video berikut agar lebih viral, mengejutkan, dan membuat penasaran. Berikan 3 alternatif. Jaga agar tetap singkat dan relevan dengan topik. Semua output WAJIB dalam Bahasa ${language}. Kembalikan HANYA dalam format JSON array berisi string, tidak ada teks lain.\n\nHook Asli: "${sceneDescription}"`;
    const payload = { contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", responseSchema: { type: "ARRAY", items: { "type": "STRING" } } } };
    try {
      const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-05-20:generateContent?key=${apiKey}`;
      const response = await fetchWithRetry(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      if (!response.ok) throw new Error(`API Hook Sharpen Error: ${response.status}`);
      const result = await response.json();
      const jsonText = result.candidates?.[0]?.content?.parts?.[0]?.text;
      if (jsonText && jsonText.trim() !== '') { 
          setSharpenedHooks(JSON.parse(jsonText)); 
      } else { 
          throw new Error("Gagal mendapatkan saran hook dari AI (respons kosong)."); 
      }
    } catch (e) { setSharpenHookError(`Gagal memproses saran hook: ${e.message}`); } finally { setIsSharpeningHook(false); }
  };
  
  // --- END: FUNGSI YOUTUBE & HOOK ---


  // --- START: FUNGSI GENERATOR KONSEP V1.9 (DIROMBAK) ---

  // Skema JSON untuk V1.9
  const v19ConceptSchema = {
    type: "OBJECT",
    properties: {
      "story_beat": { "type": "STRING", "description": "Deskripsi singkat 1-2 kalimat tentang aksi atau momen spesifik ini." },
      "creative_concept": { "type": "STRING", "description": "Ringkasan 1 kalimat dari mood/cerita utama." },
      "characters": { "type": "STRING", "description": "Detail spesifik karakter (penampilan, pakaian, ekspresi)." },
      "scene_details": { "type": "STRING", "description": "Deskripsi lingkungan, objek, dan tekstur." },
      "color_palette_lighting": { "type": "STRING", "description": "Warna dominan dan gaya pencahayaan." }
    },
    required: ["story_beat", "creative_concept", "characters", "scene_details", "color_palette_lighting"]
  };

  /**
   * Fungsi BARU V1.9: Generate Ide Topik (Mode STATIS)
   * Menghasilkan 1 objek JSON konsep V1.9
   */
  const generateTopicIdea_V1_9 = async (indonesianScene, englishScene) => {
    setIsGeneratingTopic(true);
    setTopicError(null);
    setTopicIdea(null); // Reset

    const idPrompt = `Anda adalah seorang Art Director film miniatur. Buat 1 konsep V1.9 statis berdasarkan adegan. Output WAJIB Bahasa Indonesia & JSON.\nAdegan: "${indonesianScene}"`;
    const enPrompt = `You are a Miniature Film Art Director. Create 1 static V1.9 concept based on the scene. Output MUST be English & JSON.\nScene: "${englishScene}"`;

    const idPayload = { contents: [{ parts: [{ text: idPrompt }] }], generationConfig: { responseMimeType: "application/json", responseSchema: v19ConceptSchema } };
    const enPayload = { contents: [{ parts: [{ text: enPrompt }] }], generationConfig: { responseMimeType: "application/json", responseSchema: v19ConceptSchema } };
    
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-05-20:generateContent?key=${apiKey}`;

    let parsedIdData = null;
    let parsedEnData = null;

    try {
      const results = await Promise.allSettled([
        fetchWithRetry(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(idPayload) }),
        fetchWithRetry(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(enPayload) })
      ]);

      if (results[0].status === 'fulfilled' && results[0].value.ok) {
        const idRes = await results[0].value.json();
        const idJsonText = idRes.candidates?.[0]?.content?.parts?.[0]?.text;
        if (idJsonText && idJsonText.trim() !== '') parsedIdData = JSON.parse(idJsonText);
      }
      if (results[1].status === 'fulfilled' && results[1].value.ok) {
        const enRes = await results[1].value.json();
        const enJsonText = enRes.candidates?.[0]?.content?.parts?.[0]?.text;
        if (enJsonText && enJsonText.trim() !== '') parsedEnData = JSON.parse(enJsonText);
      }
      
      if (!parsedIdData || !parsedEnData) {
          throw new Error("Gagal mendapatkan ide topik V1.9 dari AI.");
      }
      
      const resultData = { id: parsedIdData, en: parsedEnData };
      setTopicIdea(resultData); // Tetap set state
      return resultData; // Kembalikan nilainya

    } catch (e) {
      console.error("Gagal generate ide topik V1.9:", e);
      setTopicError(e.message);
      return null;
    } finally {
      setIsGeneratingTopic(false);
    }
  };

  /**
   * Fungsi BARU V1.9: Generate Story Beats (Mode CERITA)
   * Menghasilkan array berisi 4 objek JSON konsep V1.9
   */
  const generateStoryBeats_V1_9 = async (indonesianScene, englishScene, existingBeatsId = [], existingBeatsEn = []) => {
    setIsGeneratingStory(true);
    setStoryError(null);
    
    const schema = { type: "ARRAY", items: v19ConceptSchema };
    
    const idContext = existingBeatsId.length > 0
      ? `Cerita sebelumnya (jangan diulangi): ${existingBeatsId.map((b, i) => `Beat ${i+1}: ${b.story_beat}`).join('; ')}`
      : "";
    const enContext = existingBeatsEn.length > 0
      ? `Previous story (do not repeat): ${existingBeatsEn.map((b, i) => `Beat ${i+1}: ${b.story_beat}`).join('; ')}`
      : "";

    const idPrompt = `Anda adalah penulis naskah film miniatur. Kembangkan adegan ini menjadi 4 langkah cerita (story beats) V1.9. ${idContext} Buat 4 langkah cerita BARU. Jaga agar tetap dalam adegan yang sama. Output WAJIB Bahasa Indonesia & JSON Array.\nAdegan: "${indonesianScene}"`;
    const enPrompt = `You are a miniature film screenwriter. Develop this scene into 4 V1.9 story beats. ${enContext} Create 4 NEW story beats. Keep them in the same scene. Output MUST be English & JSON Array.\nScene: "${englishScene}"`;

    const idPayload = { contents: [{ parts: [{ text: idPrompt }] }], generationConfig: { responseMimeType: "application/json", responseSchema: schema } };
    const enPayload = { contents: [{ parts: [{ text: enPrompt }] }], generationConfig: { responseMimeType: "application/json", responseSchema: schema } };

    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-05-20:generateContent?key=${apiKey}`;

    let parsedIdData = null;
    let parsedEnData = null;

    try {
      const results = await Promise.allSettled([
        fetchWithRetry(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(idPayload) }),
        fetchWithRetry(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(enPayload) })
      ]);

      if (results[0].status === 'fulfilled' && results[0].value.ok) {
        const idRes = await results[0].value.json();
        const idJsonText = idRes.candidates?.[0]?.content?.parts?.[0]?.text;
        if (idJsonText && idJsonText.trim() !== '') parsedIdData = JSON.parse(idJsonText);
      }
      if (results[1].status === 'fulfilled' && results[1].value.ok) {
        const enRes = await results[1].value.json();
        const enJsonText = enRes.candidates?.[0]?.content?.parts?.[0]?.text;
        if (enJsonText && enJsonText.trim() !== '') parsedEnData = JSON.parse(enJsonText);
      }

      if (!parsedIdData || !parsedEnData || parsedIdData.length === 0 || parsedEnData.length === 0) {
        throw new Error("Gagal mendapatkan story beats V1.9 dari AI.");
      }
      
      const resultData = { id: parsedIdData, en: parsedEnData };
      setStoryBeats(prev => [...prev, ...resultData.id]); // Tambahkan ke state naskah (ID)
      return resultData; // Kembalikan nilainya

    } catch (e) {
      console.error("Gagal generate story beats V1.9:", e);
      setStoryError(e.message);
      return null;
    } finally {
      setIsGeneratingStory(false);
    }
  };

  // --- END: FUNGSI GENERATOR KONSEP V1.9 ---


  // --- START: FUNGSI TTS BARU V1.9 ---
  /**
   * Fungsi BARU V1.9: Generate Audio TTS dari Naskah
   */
  const handleGenerateTTS = async () => {
    if (storyBeats.length === 0 || isGeneratingTTS) return;

    setIsGeneratingTTS(true);
    setTtsError(null);
    setTtsAudioUrl(null);

    // Gabungkan naskah (Bahasa Indonesia)
    const fullScript = storyBeats.map((beat, index) => `Adegan ${index + 1}: ${beat.story_beat}`).join('\n');
    
    // Suara: 'Kore' (Pria), 'Puck' (Wanita)
    const selectedVoice = ttsVoice; 

    const payload = {
      contents: [{
        parts: [{ text: `Bacakan naskah ini dengan intonasi sinematik:\n${fullScript}` }]
      }],
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: selectedVoice }
          }
        }
      },
      model: "gemini-2.5-flash-preview-tts"
    };
    
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${apiKey}`;

    try {
      const response = await fetchWithRetry(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        throw new Error(`TTS API Error: ${response.statusText}`);
      }

      const result = await response.json();
      const part = result?.candidates?.[0]?.content?.parts?.[0];
      const audioData = part?.inlineData?.data;
      const mimeType = part?.inlineData?.mimeType;

      if (audioData && mimeType && mimeType.startsWith("audio/")) {
        const sampleRateMatch = mimeType.match(/rate=(\d+)/);
        const sampleRate = sampleRateMatch ? parseInt(sampleRateMatch[1], 10) : 24000; // Default 24kHz

        const pcmData = base64ToArrayBuffer(audioData);
        const pcm16 = new Int16Array(pcmData);
        const wavBlob = pcmToWav(pcm16, sampleRate);
        const audioUrl = URL.createObjectURL(wavBlob);
        
        setTtsAudioUrl(audioUrl);
      } else {
        throw new Error("Respons TTS tidak valid atau tidak berisi data audio.");
      }

    } catch (e) {
      console.error("Gagal generate TTS:", e);
      setTtsError(`Gagal membuat audio: ${e.message}`);
    } finally {
      setIsGeneratingTTS(false);
    }
  };

  // --- END: FUNGSI TTS BARU V1.9 ---


  /**
   * Handler utama saat tombol "Generate" diklik (DIROMBAK V1.9)
   */
  const handleGenerateClick = async () => {
    if (!formData.scene) {
      setError("Harap masukkan deskripsi adegan terlebih dahulu.");
      return;
    }
    
    // Reset semua
    setIsLoading(true);
    setError(null);
    setGeneratedImages([]);
    setYoutubeMetadata(null);
    setMetadataError(null);
    setSharpenedHooks([]);
    setSharpenHookError(null);
    setTopicIdea(null);
    setTopicError(null);
    setLastGenerationParams(null);
    setStoryBeats([]);
    setStoryError(null);
    setTtsAudioUrl(null);
    setTtsError(null);

    // --- START: Logika Terjemahan ---
    const baseScene = formData.scene; // Simpan adegan dasar (Indonesia)
    let englishScene = baseScene;
    try {
      englishScene = await translateToEnglish(baseScene);
    } catch (e) {
      console.error("Translation failed:", e);
      setError("Gagal menerjemahkan adegan. Menggunakan teks asli.");
    }
    // --- END: Logika Terjemahan ---

    const translatedFormData = { ...formData, scene: englishScene };
    const promptsToGenerate = [];
    let englishConcepts = []; // Array of V1.9 JSON objects
    let indonesianConcepts = []; // Array of V1.9 JSON objects
    
    // --- START: LOGIKA BARU V1.9 (Mode Statis vs Cerita) ---
    try {
      if (sequenceMode === 'statis') {
        // --- MODE STATIS ---
        const topicResult = await generateTopicIdea_V1_9(baseScene, englishScene);
        if (!topicResult) throw new Error("Gagal mendapatkan Ide Topik Statis.");
        
        // Buat 4 konsep identik untuk 4 angle
        englishConcepts = [topicResult.en, topicResult.en, topicResult.en, topicResult.en];
        indonesianConcepts = [topicResult.id, topicResult.id, topicResult.id, topicResult.id];
        
        setLastGenerationParams({ 
          mode: 'statis', 
          baseScene, 
          englishScene, 
          translatedFormData, 
          topicConceptEn: topicResult.en, // Hanya 1 konsep
          topicConceptId: topicResult.id
        });
        
      } else {
        // --- MODE CERITA ---
        const storyResult = await generateStoryBeats_V1_9(baseScene, englishScene);
        if (!storyResult) throw new Error("Gagal mendapatkan Naskah Cerita.");
        
        englishConcepts = storyResult.en; // Array dari 4 konsep
        indonesianConcepts = storyResult.id; // Array dari 4 konsep
        
        setLastGenerationParams({ 
          mode: 'cerita', 
          baseScene, 
          englishScene, 
          translatedFormData,
          storyBeatsEn: storyResult.en, // Array konsep
          storyBeatsId: storyResult.id
        });
      }
    } catch (e) {
      console.error("Gagal pada tahap konsep/cerita:", e);
      setError(e.message);
      setIsLoading(false);
      return;
    }
    // --- END: LOGIKA BARU V1.9 ---

    // --- START: PERSIAPAN PROMPT (Menggunakan Konsep V1.9) ---
    let shuffledAngles = shuffleArray(angleVariations);
    let angleIndex = 0;

    for (let i = 0; i < formData.sequenceCount; i++) {
      // Ambil konsep untuk gambar ini
      const englishConcept = englishConcepts[i];
      const indonesianConcept = indonesianConcepts[i];

      // Ambil angle unik
      if (angleIndex >= shuffledAngles.length) {
          shuffledAngles = shuffleArray(angleVariations);
          angleIndex = 0;
      }
      const uniqueAngle = shuffledAngles[angleIndex];
      angleIndex++;

      // Buat prompt gambar V1.9
      const imagePrompt = buildImagePrompt(translatedFormData, i + 1, englishConcept, uniqueAngle);
      
      // Ambil deskripsi untuk Cues (Bahasa Indonesia)
      const cueScenePrompt = indonesianConcept.story_beat || baseScene;
      
      promptsToGenerate.push({
        id: i,
        prompt: imagePrompt,
        cueScene: cueScenePrompt,
        angle: uniqueAngle,
        concept: englishConcept, // Simpan konsep EN untuk regenerasi angle
        conceptId: indonesianConcept // Simpan konsep ID untuk regenerasi angle
      });
    }
    // --- END: PERSIAPAN PROMPT ---

    // Set state awal 'loading'
    setGeneratedImages(promptsToGenerate.map(p => ({
      id: p.id,
      url: null,
      prompt: p.prompt,
      cueScene: p.cueScene,
      angle: p.angle,
      concept: p.concept, // BARU
      conceptId: p.conceptId, // BARU
      error: null,
      isLoading: true,
      editingCue: '',
      sfxCue: '',
      isCueLoading: true,
    })));

    // Proses generate gambar
    for (const item of promptsToGenerate) {
      let imageUrl = null, imageError = null;
      let cues = { editing_cue: "N/A", sfx_cue: "N/A" };
      try {
        const result = await generateSingleImage(item.prompt, formData.aspectRatio);
        imageUrl = result.url;
      } catch (e) { imageError = e.message; }
      if (imageUrl) {
        try {
          cues = await generateDirectorCues(item.cueScene);
        } catch (e) { console.error("Gagal cues:", e); }
      }
      setGeneratedImages(prev => prev.map(img => 
        img.id === item.id ? { 
          ...img, url: imageUrl, error: imageError, isLoading: false,
          editingCue: cues.editing_cue, sfxCue: cues.sfx_cue, isCueLoading: false,
        } : img
      ));
    }

    // Generate metadata YouTube
    await generateYoutubeMetadata(baseScene, englishScene);
    setIsLoading(false);
  };

  /**
   * Handler untuk tombol "Generate More" (DIROMBAK V1.9)
   */
  const handleGenerateMore = async () => {
    if (!lastGenerationParams || isGeneratingMore || isLoading) return;

    setIsGeneratingMore(true);
    const { mode, baseScene, englishScene, translatedFormData } = lastGenerationParams;
    const newImageCount = 4;
    const currentImageCount = generatedImages.length;
    
    let englishConcepts = [];
    let indonesianConcepts = [];

    // --- START: LOGIKA BARU V1.9 (Mode Statis vs Cerita) ---
    try {
      if (mode === 'statis') {
        // --- MODE STATIS ---
        // Gunakan konsep yang sama dari generate pertama
        const topicConceptEn = lastGenerationParams.topicConceptEn;
        const topicConceptId = lastGenerationParams.topicConceptId;
        englishConcepts = [topicConceptEn, topicConceptEn, topicConceptEn, topicConceptEn];
        indonesianConcepts = [topicConceptId, topicConceptId, topicConceptId, topicConceptId];

      } else {
        // --- MODE CERITA (Lanjutkan Cerita) ---
        const storyResult = await generateStoryBeats_V1_9(
          baseScene, 
          englishScene, 
          lastGenerationParams.storyBeatsId, // Kirim konteks
          lastGenerationParams.storyBeatsEn  // Kirim konteks
        );
        if (!storyResult) throw new Error("Gagal melanjutkan Naskah Cerita.");
        
        englishConcepts = storyResult.en; // Array 4 konsep BARU
        indonesianConcepts = storyResult.id; // Array 4 konsep BARU
        
        // Update lastGenerationParams dengan cerita baru
        setLastGenerationParams(prev => ({
          ...prev,
          storyBeatsEn: [...prev.storyBeatsEn, ...storyResult.en],
          storyBeatsId: [...prev.storyBeatsId, ...storyResult.id]
        }));
      }
    } catch (e) {
      console.error("Gagal pada tahap konsep/cerita (Generate More):", e);
      setError(e.message); // Tampilkan error di global
      setIsGeneratingMore(false);
      return;
    }
    // --- END: LOGIKA BARU V1.9 ---


    // --- Logika Angle Unik (Sama seperti sebelumnya) ---
    const usedAngles = generatedImages.map(img => img.angle);
    const availableAngles = angleVariations.filter(a => !usedAngles.includes(a));
    let shuffledAngles;
    if (availableAngles.length > 0) { shuffledAngles = shuffleArray(availableAngles); }
    else { shuffledAngles = shuffleArray(angleVariations); }
    // --- End Logika Angle ---

    const promptsToGenerate = [];
    for (let i = 0; i < newImageCount; i++) {
      const newId = currentImageCount + i;
      const uniqueAngle = shuffledAngles[i % shuffledAngles.length];
      const englishConcept = englishConcepts[i];
      const indonesianConcept = indonesianConcepts[i];

      const cueScenePrompt = indonesianConcept.story_beat || baseScene;
      const prompt = buildImagePrompt(translatedFormData, newId + 1, englishConcept, uniqueAngle);
      
      promptsToGenerate.push({
        id: newId,
        prompt: prompt,
        cueScene: cueScenePrompt,
        angle: uniqueAngle,
        concept: englishConcept, // Simpan konsep
        conceptId: indonesianConcept
      });
    }

    // Set state 'loading' untuk 4 gambar BARU (append)
    setGeneratedImages(prev => [
      ...prev,
      ...promptsToGenerate.map(p => ({
        id: p.id,
        url: null,
        prompt: p.prompt,
        cueScene: p.cueScene,
        angle: p.angle,
        concept: p.concept, // BARU
        conceptId: p.conceptId, // BARU
        error: null,
        isLoading: true,
        editingCue: '', sfxCue: '', isCueLoading: true,
      }))
    ]);

    // Proses 4 prompt baru
    for (const item of promptsToGenerate) {
      let imageUrl = null, imageError = null;
      let cues = { editing_cue: "N/A", sfx_cue: "N/A" };
      try {
        const result = await generateSingleImage(item.prompt, formData.aspectRatio);
        imageUrl = result.url;
      } catch (e) { imageError = e.message; }
      if (imageUrl) {
        try {
          cues = await generateDirectorCues(item.cueScene);
        } catch (e) { console.error("Gagal cues (more):", e); }
      }
      setGeneratedImages(prev => prev.map(img => 
        img.id === item.id ? { 
          ...img, url: imageUrl, error: imageError, isLoading: false,
          editingCue: cues.editing_cue, sfxCue: cues.sfx_cue, isCueLoading: false,
        } : img
      ));
    }

    setIsGeneratingMore(false);
  };

  /**
   * Fungsi untuk regenerasi gambar via dropdown angle (DIROMBAK V1.9)
   */
  const handleAngleChange = async (id, newAngle) => {
    const imageToUpdate = generatedImages.find(img => img.id === id);
    if (!imageToUpdate || !lastGenerationParams || imageToUpdate.isLoading) return;
    
    // AMBIL KONSEP YANG TEPAT DARI GAMBAR INI (BUKAN DARI GLOBAL)
    const { translatedFormData } = lastGenerationParams;
    const concept = imageToUpdate.concept; // Konsep EN yang tersimpan di gambar
    const conceptId = imageToUpdate.conceptId; // Konsep ID yang tersimpan di gambar
    
    // 1. Bangun prompt V1.9 baru
    const newPrompt = buildImagePrompt(
      translatedFormData,
      imageToUpdate.id + 1,
      concept, // Gunakan konsep spesifik gambar ini
      newAngle // Gunakan angle baru
    );

    // 2. Set status loading
    setGeneratedImages(prev => prev.map(img =>
      img.id === id ? { 
        ...img, isLoading: true, error: null, isCueLoading: true, 
        prompt: newPrompt, angle: newAngle // Simpan angle & prompt baru
      } : img
    ));

    let imageUrl = null, imageError = null;
    let cues = { editing_cue: "N/A", sfx_cue: "N/A" };

    try {
      const result = await generateSingleImage(newPrompt, formData.aspectRatio);
      imageUrl = result.url;
    } catch (e) { imageError = e.message; }

    if (imageUrl) {
      try {
        // Generate cues pakai story beat (dari konsep ID)
        cues = await generateDirectorCues(conceptId.story_beat || lastGenerationParams.baseScene);
      } catch (e) { console.error("Gagal cues (angle change):", e); }
    }
    
    // 5. Update state
    setGeneratedImages(prev => prev.map(img =>
      img.id === id ? { 
        ...img, url: imageUrl, error: imageError, isLoading: false,
        editingCue: cues.editing_cue, sfxCue: cues.sfx_cue, isCueLoading: false,
      } : img
    ));
  };


  /**
   * Fungsi untuk mencoba ulang (dari modal)
   */
  const handleRetryImage = async (id, newPrompt, cueScene) => {
  // ... (Kode handleRetryImage tidak berubah, potong untuk keringkasan) ...
    setIsRegenerating(true);
    // Set status loading untuk card spesifik itu
    setGeneratedImages(prev => prev.map(img =>
      img.id === id ? { ...img, isLoading: true, error: null, isCueLoading: true, prompt: newPrompt } : img
    ));

    let imageUrl = null;
    let imageError = null;
    let cues = { editing_cue: "N/A", sfx_cue: "N/A" };

    try {
      // 1. Generate Gambar
      const result = await generateSingleImage(newPrompt, formData.aspectRatio);
      imageUrl = result.url;
    } catch (e) {
      console.error("Gagal mencoba ulang gambar:", e);
      imageError = e.message;
    }

    if (imageUrl) {
      // 2. Generate Cues HANYA JIKA gambar berhasil
      // Gunakan 'cueScene' asli, karena prompt baru mungkin di-tweak
      try {
        cues = await generateDirectorCues(cueScene);
      } catch (e) {
        console.error("Gagal membuat cues:", e);
        cues = { editing_cue: "Gagal generate", sfx_cue: "Gagal generate" };
      }
    }
    
    // 3. Update state
    setGeneratedImages(prev => prev.map(img =>
      img.id === id ? { 
        ...img, 
        url: imageUrl,
        error: imageError,
        isLoading: false,
        editingCue: cues.editing_cue,
        sfxCue: cues.sfx_cue,
        isCueLoading: false,
      } : img
    ));
    
    setIsRegenerating(false);
    handleCloseModal(); // Tutup modal setelah selesai
  };

  /**
   * Fungsi untuk menyalin teks ke clipboard
   */
  const handleCopyToClipboard = (key, text) => {
  // ... (Kode handleCopyToClipboard tidak berubah, potong untuk keringkasan) ...
    const textArea = document.createElement("textarea");
    textArea.value = text;
    textArea.style.position = "fixed"; textArea.style.left = "-9999px";
    document.body.appendChild(textArea);
    textArea.focus(); textArea.select();
    try {
      document.execCommand('copy');
      setCopiedStates(prev => ({ ...prev, [key]: true }));
      setTimeout(() => setCopiedStates(prev => ({ ...prev, [key]: false })), 2000);
    } catch (err) { console.error('Fallback: Gagal menyalin', err); }
    document.body.removeChild(textArea);
  };
  
  // --- START: Fungsi Modal Baru ---
  const handleOpenModal = (image) => {
  // ... (Kode handleOpenModal tidak berubah, potong untuk keringkasan) ...
    setEditingImage(image);
    setCustomPrompt(image.prompt); // Isi textarea dengan prompt yang ada
  };
  
  const handleCloseModal = () => {
  // ... (Kode handleCloseModal tidak berubah, potong untuk keringkasan) ...
    setEditingImage(null);
    setCustomPrompt('');
    setIsRegenerating(false);
  };

  const handleModalSubmit = () => {
  // ... (Kode handleModalSubmit tidak berubah, potong untuk keringkasan) ...
    if (!editingImage || !customPrompt) return;
    // Panggil retry dengan prompt baru dari state `customPrompt`
    handleRetryImage(editingImage.id, customPrompt, editingImage.cueScene);
  };
  
  // --- END: Fungsi Modal Baru ---

  // --- START: Komponen Section ---
  const Section = ({ title, icon: Icon, children }) => (
  // ... (Kode Section tidak berubah, potong untuk keringkasan) ...
    <div className="mb-8">
      <div className="flex justify-between items-center mb-4">
        <h3 className="text-xl font-bold text-zinc-800 dark:text-200 flex items-center gap-3">
          <span className="bg-zinc-200 dark:bg-zinc-800 p-2 rounded-lg"><Icon size={20} /></span> {title}
        </h3>
      </div> 
      {children}
    </div>
  );
  // --- END: Komponen Section ---


  return (
    <>
      <style>{` @import url('https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700;800&display=swap'); body, .font-sans { font-family: 'Poppins', sans-serif; } `}</style>

      {/* --- START: Render Modal --- */}
      <RegenerateModal
          isOpen={editingImage !== null}
          onClose={handleCloseModal}
          onSubmit={handleModalSubmit}
          prompt={customPrompt}
          setPrompt={setCustomPrompt}
          isLoading={isRegenerating}
      />
      {/* --- END: Render Modal --- */}

      <div className="min-h-screen bg-zinc-100 dark:bg-zinc-950 p-4 sm:p-6 lg:p-8 text-zinc-900 dark:text-zinc-100 transition-colors duration-300">
        <div className="max-w-7xl mx-auto">
          <header className="text-center py-8 sm:py-12 px-4">
            <h1 className="text-5xl sm:text-6xl font-bold text-zinc-900 dark:text-white tracking-tight mb-4">Zero Tone</h1>
            <p className="mt-3 text-lg text-zinc-600 dark:text-zinc-400 max-w-2xl mx-auto">Buat image generator sequence</p>
            
            {/* --- START: Changelog UI --- */}
            <div className="mt-4 max-w-lg mx-auto text-left">
              <div 
                className="flex justify-center items-center cursor-pointer text-sm text-zinc-500 dark:text-zinc-400"
                onClick={() => setIsChangelogVisible(!isChangelogVisible)}
              >
                <span className="font-medium">Versi {currentVersion}</span>
                <button className="flex items-center gap-1 hover:text-zinc-700 dark:hover:text-zinc-200">
                  {isChangelogVisible ? 'Sembunyikan' : 'Lihat Pembaruan'}
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" className={`transition-transform duration-200 ${isChangelogVisible ? 'rotate-180' : ''}`}>
                    <path d="M4.94 5.72656L8 8.78656L11.06 5.72656L12 6.66656L8 10.6666L4 6.66656L4.94 5.72656Z" fill="currentColor"/>
                  </svg>
                </button>
              </div>

              {isChangelogVisible && (
                <div className="mt-3 p-4 bg-zinc-100 dark:bg-zinc-800/50 rounded-lg border border-zinc-200 dark:border-zinc-700 max-h-48 overflow-y-auto">
                  <ul className="space-y-3">
                    {changelog.map((entry) => (
                      <li key={entry.version} className="text-sm">
                        <strong className="text-zinc-800 dark:text-zinc-100">{entry.version}</strong>
                        <ul className="list-disc list-inside pl-2 mt-1 text-zinc-600 dark:text-zinc-300">
                          {entry.features.map((feature, idx) => (
                            <li key={idx}>{feature}</li>
                          ))}
                        </ul>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            {/* --- END: Changelog UI --- */}
            
          </header>
          
          <main className="grid lg:grid-cols-5 gap-6">
            {/* Kolom Form (Kiri) */}
            <div className="lg:col-span-2 flex flex-col gap-6">
              <div className="bg-white/60 dark:bg-zinc-900/60 backdrop-blur-xl rounded-2xl shadow-lg border border-zinc-200 dark:border-zinc-800 p-6 sm:p-8 sticky top-6">
                <h2 className="text-2xl font-bold text-zinc-800 dark:text-zinc-100 mb-6">Parameter Gambar</h2>
                <div className="space-y-5">
                  
                  {/* Tipe Gambar (Radio) */}
                  <div>
                    <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">Tipe Prompt Template</label>
                    <div className="flex gap-1 bg-zinc-200 dark:bg-zinc-800 p-1 rounded-full">
                      <button 
                        onClick={() => setFormData({ ...formData, imageType: 'tinyMiniature' })} 
                        className={`w-full py-1.5 px-3 rounded-full text-sm font-semibold transition-all ${formData.imageType === 'tinyMiniature' ? 'bg-white dark:bg-zinc-700 text-zinc-800 dark:text-white shadow' : 'text-zinc-600 dark:text-zinc-400 hover:bg-white/50 dark:hover:bg-zinc-700/50'}`}
                      >
                        Tiny Miniature
                      </button>
                    </div>
                  </div>

                  {/* Deskripsi Adegan (Text Area) */}
                  <div>
                    <label htmlFor="scene-desc" className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">Deskripsi Adegan (Scene/Subject/Action)</label>
                    <textarea 
                      id="scene-desc"
                      placeholder="Contoh: Astronot kecil berdiri di atas tombol 'Enter' keyboard raksasa" 
                      value={formData.scene} 
                      onChange={(e) => setFormData({ ...formData, scene: e.target.value })} 
                      className="w-full px-4 py-2 bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent transition min-h-[100px]"
                      rows={4}
                    />
                  </div>
                  
                  {/* --- START: TIPE SEQUENCE BARU V1.9 --- */}
                  <div>
                    <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">Tipe Sequence</label>
                    <div className="flex gap-1 bg-zinc-200 dark:bg-zinc-800 p-1 rounded-full">
                      <button 
                        onClick={() => setSequenceMode('statis')} 
                        className={`w-full py-1.5 px-3 rounded-full text-sm font-semibold transition-all ${sequenceMode === 'statis' ? 'bg-white dark:bg-zinc-700 text-zinc-800 dark:text-white shadow' : 'text-zinc-600 dark:text-zinc-400 hover:bg-white/50 dark:hover:bg-zinc-700/50'}`}
                      >
                        Mode Statis (Variasi Angle)
                      </button>
                      <button 
                        onClick={() => setSequenceMode('cerita')} 
                        className={`w-full py-1.5 px-3 rounded-full text-sm font-semibold transition-all ${sequenceMode === 'cerita' ? 'bg-white dark:bg-zinc-700 text-zinc-800 dark:text-white shadow' : 'text-zinc-600 dark:text-zinc-400 hover:bg-white/50 dark:hover:bg-zinc-700/50'}`}
                      >
                        Mode Cerita (Progresi)
                      </button>
                    </div>
                  </div>
                  {/* --- END: TIPE SEQUENCE BARU V1.9 --- */}
                  
                  {/* Dropdown Grid (Lighting, Lens, DoF) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">Gaya Pencahayaan</label>
                      <select value={formData.lightingStyle} onChange={(e) => setFormData({ ...formData, lightingStyle: e.target.value })} className="w-full px-4 py-2 bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent appearance-none transition">
                        {lightingOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                      </select>
                    </div>
                     <div>
                      <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">Tipe Lensa</label>
                      <select value={formData.lensType} onChange={(e) => setFormData({ ...formData, lensType: e.target.value })} className="w-full px-4 py-2 bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent appearance-none transition">
                        {lensOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">Depth of Field (Bokeh)</label>
                    <select value={formData.depthOfField} onChange={(e) => setFormData({ ...formData, depthOfField: e.target.value })} className="w-full px-4 py-2 bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent appearance-none transition">
                      {dofOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                    </select>
                  </div>
                  
                  {/* Radio Grid (Flare, Aspect Ratio) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">Efek Lens Flare</label>
                      <div className="flex gap-1 bg-zinc-200 dark:bg-zinc-800 p-1 rounded-full">
                        <button onClick={() => setFormData({ ...formData, lensFlare: 'Ada' })} className={`w-full py-1.5 px-3 rounded-full text-sm font-semibold transition-all ${formData.lensFlare === 'Ada' ? 'bg-white dark:bg-zinc-700 text-zinc-800 dark:text-white shadow' : 'text-zinc-600 dark:text-zinc-400 hover:bg-white/50 dark:hover:bg-zinc-700/50'}`}>Ada</button>
                        <button onClick={() => setFormData({ ...formData, lensFlare: 'Tidak Ada' })} className={`w-full py-1.5 px-3 rounded-full text-sm font-semibold transition-all ${formData.lensFlare === 'Tidak Ada' ? 'bg-white dark:bg-zinc-700 text-zinc-800 dark:text-white shadow' : 'text-zinc-600 dark:text-zinc-400 hover:bg-white/50 dark:hover:bg-zinc-700/50'}`}>Tidak Ada</button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2">Rasio Aspek</label>
                      <div className="flex gap-1 bg-zinc-200 dark:bg-zinc-800 p-1 rounded-full">
                        <button onClick={() => setFormData({ ...formData, aspectRatio: '1:1' })} className={`w-full py-1.5 px-3 rounded-full text-sm font-semibold transition-all ${formData.aspectRatio === '1:1' ? 'bg-white dark:bg-zinc-700 text-zinc-800 dark:text-white shadow' : 'text-zinc-600 dark:text-zinc-400 hover:bg-white/50 dark:hover:bg-zinc-700/50'}`}>1:1</button>
                        <button onClick={() => setFormData({ ...formData, aspectRatio: '9:16' })} className={`w-full py-1.5 px-3 rounded-full text-sm font-semibold transition-all ${formData.aspectRatio === '9:16' ? 'bg-white dark:bg-zinc-700 text-zinc-800 dark:text-white shadow' : 'text-zinc-600 dark:text-zinc-400 hover:bg-white/50 dark:hover:bg-zinc-700/50'}`}>9:16</button>
                        <button onClick={() => setFormData({ ...formData, aspectRatio: '16:9' })} className={`w-full py-1.5 px-3 rounded-full text-sm font-semibold transition-all ${formData.aspectRatio === '16:9' ? 'bg-white dark:bg-zinc-700 text-zinc-800 dark:text-white shadow' : 'text-zinc-600 dark:text-zinc-400 hover:bg-white/50 dark:hover:bg-zinc-700/5BY'}`}>16:9</button>
                      </div>
                    </div>
                  </div>
                </div>
                
                {/* Tombol Aksi */}
                <div className="flex items-center gap-4 mt-8">
                  <button onClick={handleGenerateClick} disabled={isLoading || !formData.scene} className="w-full flex items-center justify-center gap-2 bg-blue-600 text-white font-bold py-3 px-4 rounded-full hover:bg-blue-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg hover:shadow-blue-500/30">
                    {isLoading ? <LoaderCircle className="animate-spin" /> : <Sparkles />} 
                    {isLoading ? `Membuat 4 Gambar...` : 'Generate Sequence'}
                  </button>
                  <button onClick={handleReset} title="Reset Form" className="p-3 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-full transition"><RotateCcw /></button>
                </div>
                
                {/* Tombol Hook */}
                <button 
                  onClick={() => handleSharpenHook(formData.scene, "Bahasa Indonesia")} 
                  disabled={isSharpeningHook || !formData.scene} 
                  className="w-full mt-4 flex items-center justify-center gap-2 text-sm bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 font-medium py-3 px-4 rounded-full transition disabled:opacity-60"
                >
                  <Lightbulb size={16} className="text-blue-500"/> 
                  {isSharpeningHook ? 'Menajamkan...' : 'Tajamkan Hook (Deskripsi Adegan)'}
                </button>

                {error && (
                  <div className="mt-4 text-red-600 bg-red-50 dark:bg-red-900/20 p-3 rounded-lg text-sm flex items-center gap-2">
                    <AlertCircle size={18} /> <span>{error}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Kolom Hasil (Kanan) */}
            <div className="lg:col-span-3 flex flex-col gap-6">
              <div className="bg-white/60 dark:bg-zinc-900/60 backdrop-blur-xl rounded-2xl shadow-lg border border-zinc-200 dark:border-zinc-800 p-6 sm:p-8 min-h-[400px]">
                {isLoading && generatedImages.length === 0 && (
                    <div className="flex flex-col items-center justify-center h-full">
                        <LoaderCircle size={48} className="text-blue-500 animate-spin" />
                        <p className="mt-4 text-zinc-600 dark:text-zinc-400">
                          {sequenceMode === 'cerita' ? 'AI sedang menulis naskah...' : 'AI sedang menyiapkan 4 gambar...'}
                        </p>
                    </div>
                )}
                
                {!isLoading && !error && generatedImages.length === 0 && !topicIdea && storyBeats.length === 0 && (
                    <div className="flex flex-col items-center justify-center h-full text-center text-zinc-500 dark:text-zinc-400 min-h-[400px]">
                        <ImageIcon size={48} className="mb-4 text-zinc-400" />
                        <h3 className="font-bold text-lg text-zinc-700 dark:text-zinc-200">Hasil Akan Muncul Di Sini</h3>
                        <p className="text-sm max-w-xs mx-auto">Isi form di sebelah kiri dan klik "Generate Sequence" untuk memulai.</p>
                    </div>
                )}
                
                {/* --- START: HASIL IDE TOPIK (Mode Statis) --- */}
                {/* HANYA TAMPIL JIKA MODE STATIS */}
                {sequenceMode === 'statis' && (isGeneratingTopic || topicError || topicIdea) && (
                  <div className="mb-8">
                    <Section title="Ide Topik (Konsep Kreatif)" icon={Lightbulb}>
                      {isGeneratingTopic ? (
                        <div className="flex items-center text-zinc-600 dark:text-zinc-400">
                          <LoaderCircle size={18} className="animate-spin mr-2"/>
                          <span>AI sedang merumuskan konsep...</span>
                        </div>
                      ) : topicError ? (
                        <div className="text-red-600 text-sm">{topicError}</div>
                      ) : topicIdea && (
                        <>
                          <div className="flex border-b border-zinc-300 dark:border-zinc-700 mb-4">
                            <button 
                              onClick={() => setActiveTopicLangTab('id')} 
                              className={`py-2 px-4 text-sm sm:text-base font-semibold transition-colors ${activeTopicLangTab === 'id' ? 'border-b-2 border-blue-500 text-blue-500 dark:text-blue-400' : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'}`}
                            > Indonesia </button>
                            <button 
                              onClick={() => setActiveTopicLangTab('en')} 
                              className={`py-2 px-4 text-sm sm:text-base font-semibold transition-colors ${activeTopicLangTab === 'en' ? 'border-b-2 border-blue-500 text-blue-500 dark:text-blue-400' : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'}`}
                            > English </button>
                          </div>

                          {topicIdea[activeTopicLangTab] ? (
                            <div className="relative animate-fadeIn">
                              {/* Tampilkan JSON yang diformat dengan baik */}
                              <pre className="w-full p-3 bg-zinc-100 dark:bg-zinc-800/50 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap font-mono">
                                {JSON.stringify(topicIdea[activeTopicLangTab], null, 2)}
                              </pre>
                              <button 
                                onClick={() => handleCopyToClipboard(`topicIdea-${activeTopicLangTab}`, JSON.stringify(topicIdea[activeTopicLangTab], null, 2))} 
                                title="Salin Konsep" 
                                className="absolute top-2 right-2 text-zinc-500 hover:text-blue-500 p-1"
                              >
                                {copiedStates[`topicIdea-${activeTopicLangTab}`] ? <Check size={16} className="text-green-500"/> : <Copy size={16}/>}
                              </button>
                            </div>
                          ) : (
                             <div className="text-center text-zinc-500 dark:text-zinc-400 p-4">
                                <AlertCircle size={24} className="mx-auto mb-2" />
                                <p>Ide topik untuk bahasa ini tidak tersedia.</p>
                              </div>
                          )}
                        </>
                      )}
                    </Section>
                  </div>
                )}
                {/* --- END: HASIL IDE TOPIK (Mode Statis) --- */}
                
                {/* --- START: NASKAH CERITA BARU V1.9 (Mode Cerita) --- */}
                {/* HANYA TAMPIL JIKA MODE CERITA */}
                {sequenceMode === 'cerita' && (isGeneratingStory || storyError || storyBeats.length > 0) && (
                  <div className="mb-8">
                    <Section title="Naskah Cerita (Story Beats)" icon={Mic}>
                      {isGeneratingStory && storyBeats.length === 0 ? (
                        <div className="flex items-center text-zinc-600 dark:text-zinc-400">
                          <LoaderCircle size={18} className="animate-spin mr-2"/>
                          <span>AI sedang menulis 4 langkah cerita...</span>
                        </div>
                      ) : storyError ? (
                        <div className="text-red-600 text-sm">{storyError}</div>
                      ) : storyBeats.length > 0 && (
                        <div className="animate-fadeIn">
                          {/* Konten Naskah */}
                          <div className="bg-zinc-100 dark:bg-zinc-800/50 p-4 rounded-lg border border-zinc-200 dark:border-zinc-700">
                            <ol className="list-decimal list-inside space-y-3">
                              {storyBeats.map((beat, index) => (
                                <li key={index} className="text-sm text-zinc-800 dark:text-zinc-200">
                                  <strong className="font-semibold">Beat {index + 1}:</strong> {beat.story_beat}
                                </li>
                              ))}
                            </ol>
                            {isGeneratingStory && (
                              <div className="flex items-center text-sm text-blue-600 dark:text-blue-400 mt-3">
                                <LoaderCircle size={16} className="animate-spin mr-2"/>
                                <span>AI sedang melanjutkan cerita (Beat {storyBeats.length + 1}-...)...</span>
                              </div>
                            )}
                          </div>
                          
                          {/* Kontrol TTS */}
                          <div className="mt-4 p-4 bg-zinc-100 dark:bg-zinc-800/50 rounded-lg border border-zinc-200 dark:border-zinc-700">
                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                              {/* Pilihan Suara */}
                              <div>
                                <label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1">Pilih Suara</label>
                                <div className="flex gap-1 bg-zinc-200 dark:bg-zinc-800 p-1 rounded-full">
                                  <button 
                                    onClick={() => setTtsVoice('Kore')} 
                                    className={`w-full py-1.5 px-4 rounded-full text-sm font-semibold transition-all ${ttsVoice === 'Kore' ? 'bg-white dark:bg-zinc-700 text-zinc-800 dark:text-white shadow' : 'text-zinc-600 dark:text-zinc-400 hover:bg-white/50 dark:hover:bg-zinc-700/50'}`}
                                  >Pria (Kore)</button>
                                  <button 
                                    onClick={() => setTtsVoice('Puck')} 
                                    className={`w-full py-1.5 px-4 rounded-full text-sm font-semibold transition-all ${ttsVoice === 'Puck' ? 'bg-white dark:bg-zinc-700 text-zinc-800 dark:text-white shadow' : 'text-zinc-600 dark:text-zinc-400 hover:bg-white/50 dark:hover:bg-zinc-700/50'}`}
                                  >Wanita (Puck)</button>
                                </div>
                              </div>
                              {/* Tombol Generate */}
                              <button
                                onClick={handleGenerateTTS}
                                disabled={isGeneratingTTS}
                                className="w-full sm:w-auto flex-shrink-0 flex items-center justify-center gap-2 bg-blue-600 text-white font-bold py-2.5 px-5 rounded-full hover:bg-blue-700 transition-all disabled:opacity-50"
                              >
                                {isGeneratingTTS ? <Loader2 className="animate-spin" size={18}/> : <Play size={18}/>}
                                {isGeneratingTTS ? 'Membuat Audio...' : 'Generate Audio'}
                              </button>
                            </div>
                            
                            {/* Player Audio */}
                            {ttsAudioUrl && !isGeneratingTTS && (
                              <audio controls src={ttsAudioUrl} className="w-full mt-4">
                                Browser Anda tidak mendukung elemen audio.
                              </audio>
                            )}
                            {ttsError && (
                              <div className="mt-3 text-red-600 text-sm flex items-center gap-2">
                                <AlertCircle size={16} /> <span>{ttsError}</span>
                              </div>
                            )}
                          </div>

                        </div>
                      )}
                    </Section>
                  </div>
                )}
                {/* --- END: NASKAH CERITA BARU V1.9 --- */}
                
                {/* --- START: HASIL GAMBAR (DENGAN JUDUL BARU) --- */}
                {generatedImages.length > 0 && (
                    <Section title="Hasil Gambar Sequence" icon={ImageIcon}>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {generatedImages.map((image) => (
                          <ImageResultCard
                            key={image.id}
                            image={image}
                            aspectRatio={formData.aspectRatio}
                            onRetry={handleOpenModal}
                            onCopyPrompt={handleCopyToClipboard}
                            copied={copiedStates[`prompt-${image.id}`] || false}
                            // DIUBAH V1.9: Kirim 12 angle
                            angleVariations={angleVariations}
                            onAngleChange={handleAngleChange}
                            isBusy={isLoading || isGeneratingMore || isRegenerating || isGeneratingStory}
                          />
                        ))}
                      </div>
                      
                      {/* --- TOMBOL GENERATE MORE (DINAMIS V1.9) --- */}
                      {generatedImages.length > 0 && !isLoading && (
                        <div className="mt-6 flex justify-center">
                          <button 
                            onClick={handleGenerateMore} 
                            disabled={isGeneratingMore || isLoading || isGeneratingStory} 
                            className="w-full max-w-sm flex items-center justify-center gap-2 bg-blue-600/10 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400 font-bold py-3 px-4 rounded-full hover:bg-blue-600/20 dark:hover:bg-blue-500/20 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            {isGeneratingMore ? <LoaderCircle className="animate-spin" /> : <Sparkles />} 
                            {isGeneratingMore ? `Membuat 4 Lagi...` : (sequenceMode === 'statis' ? 'Generate 4 More' : 'Lanjutkan Cerita (4 More)')}
                          </button>
                        </div>
                      )}
                      {/* --- END TOMBOL GENERATE MORE --- */}
                      
                    </Section>
                )}
                {/* --- END: HASIL GAMBAR --- */}


                {/* --- START: HASIL HOOK BARU --- */}
                {(isSharpeningHook || sharpenHookError || sharpenedHooks.length > 0) && (
                  <div className="mt-8">
                    <Section title="Saran Hook Viral" icon={Lightbulb}>
                      {isSharpeningHook ? (
                          <div className="flex items-center text-zinc-600 dark:text-zinc-400"><LoaderCircle size={18} className="animate-spin mr-2"/><span>AI sedang memikirkan ide...</span></div>
                      ) : sharpenHookError ? (
                          <div className="text-red-600 text-sm">{sharpenHookError}</div>
                      ) : (
                        <ul className="space-y-2">
                          {sharpenedHooks.map((hook, index) => (
                            <li key={index} className="flex items-center justify-between bg-zinc-100 dark:bg-zinc-800/50 p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700">
                              <span className="text-sm">{hook}</span>
                              <button onClick={() => handleCopyToClipboard(`hook-${index}`, hook)} title="Salin hook" className="text-zinc-500 hover:text-blue-500 p-1">{copiedStates[`hook-${index}`] ? <Check size={16} className="text-green-500"/> : <Copy size={16}/>}</button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </Section>
                  </div>
                )}
                {/* --- END: HASIL HOOK BARU --- */}
                
                
                {/* --- START: HASIL YOUTUBE BARU --- */}
                {(isGeneratingMetadata || metadataError || youtubeMetadata) && (
                  <div className="mt-8">
                    <Section title="Saran Optimasi YouTube" icon={Youtube}>
                      {isGeneratingMetadata ? (
                        <div className="flex items-center text-zinc-600 dark:text-zinc-400">
                          <LoaderCircle size={18} className="animate-spin mr-2"/>
                          <span>AI sedang membuat metadata...</span>
                        </div>
                      ) : metadataError ? (
                        <div className="text-red-600 text-sm">{metadataError}</div>
                      ) : youtubeMetadata && (
                        <>
                          {/* Tombol Tab */}
                          <div className="flex border-b border-zinc-300 dark:border-zinc-700 mb-4">
                            <button 
                              onClick={() => setActiveLangTab('id')} 
                              className={`py-2 px-4 text-sm sm:text-base font-semibold transition-colors ${activeLangTab === 'id' ? 'border-b-2 border-blue-500 text-blue-500 dark:text-blue-400' : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'}`}
                            > Indonesia </button>
                            <button 
                              onClick={() => setActiveLangTab('en')} 
                              className={`py-2 px-4 text-sm sm:text-base font-semibold transition-colors ${activeLangTab === 'en' ? 'border-b-2 border-blue-500 text-blue-500 dark:text-blue-400' : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'}`}
                            > English </button>
                          </div>

                          {/* Konten Tab */}
                          {youtubeMetadata[activeLangTab] ? (
                            <div className="space-y-6 animate-fadeIn">
                              {/* Pilihan Judul */}
                              <div>
                                <h4 className="text-base font-semibold text-zinc-800 dark:text-zinc-200 mb-3">Pilihan Judul</h4>
                                <ul className="space-y-2">
                                  {youtubeMetadata[activeLangTab].titles.map((title, index) => (
                                    <li key={index} className="flex justify-between items-center bg-zinc-100 dark:bg-zinc-800/50 p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700">
                                      <span className="text-sm pr-2">{title}</span>
                                      <button 
                                        onClick={() => handleCopyToClipboard(`title-${activeLangTab}-${index}`, title)} 
                                        title="Salin Judul" 
                                        className="text-zinc-500 hover:text-blue-500 p-1 flex-shrink-0"
                                      >
                                        {copiedStates[`title-${activeLangTab}-${index}`] ? <Check size={16} className="text-green-500"/> : <Copy size={16}/>}
                                      </button>
                                    </li>
                                  ))}
                                </ul>
                              </div>

                              {/* Deskripsi */}
                              <div>
                                <div className="flex justify-between items-center mb-3">
                                  <h4 className="text-base font-semibold text-zinc-800 dark:text-zinc-200">Deskripsi</h4>
                                  <button 
                                    onClick={() => handleCopyToClipboard(`desc-${activeLangTab}`, youtubeMetadata[activeLangTab].description)}
                                    className="text-sm font-medium text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 flex items-center gap-1"
                                  >
                                    {copiedStates[`desc-${activeLangTab}`] ? <><Check size={14}/> Tersalin</> : <><Copy size={14}/> Salin</>}
                                  </button>
                                </div>
                                <p className="text-sm text-zinc-700 dark:text-zinc-300 whitespace-pre-line bg-zinc-100 dark:bg-zinc-800/50 p-3 rounded-lg border border-zinc-200 dark:border-zinc-700">
                                  {youtubeMetadata[activeLangTab].description}
                                </p>
                              </div>

                              {/* Tags & Hashtags... (tidak berubah) */}
                              
                            </div>
                          ) : (
                              <div className="text-center text-zinc-500 dark:text-zinc-400 p-4">
                                <AlertCircle size={24} className="mx-auto mb-2" />
                                <p>Metadata untuk bahasa ini tidak tersedia.</p>
                              </div>
                          )}
                        </>
                      )}
                    </Section>
                  </div>
                )}
                {/* --- END: HASIL YOUTUBE BARU --- */}

              </div>
            </div>
          </main>
        </div>
      </div>
    </>
  );
};

/**
 * Komponen Card untuk menampilkan hasil gambar
 */
const ImageResultCard = ({ 
  image, 
  aspectRatio, 
  onRetry, 
  onCopyPrompt, 
  copied,
  angleVariations,  // DIUBAH: Sekarang ada 12
  onAngleChange,
  isBusy
}) => {
  const getAspectRatioClass = (ratio) => {
  // ... (Kode getAspectRatioClass tidak berubah, potong untuk keringkasan) ...
    switch (ratio) {
      case '1:1': return 'aspect-square';
      case '9:16': return 'aspect-[9/16]';
      case '16:9': return 'aspect-video';
      default: return 'aspect-square';
    }
  };

  const handleSelectAngle = (e) => {
  // ... (Kode handleSelectAngle tidak berubah, potong untuk keringkasan) ...
    const newAngle = e.target.value;
    if (newAngle !== image.angle) {
      onAngleChange(image.id, newAngle);
    }
  };

  return (
    <div className="bg-zinc-100 dark:bg-zinc-800/50 rounded-lg p-3 border border-zinc-200 dark:border-zinc-800 flex flex-col">
      <div className={`bg-zinc-200 dark:bg-zinc-800 rounded-md mb-3 flex items-center justify-center overflow-hidden relative ${getAspectRatioClass(aspectRatio)}`}>
        {image.isLoading ? (
          <div className="animate-pulse flex flex-col items-center text-zinc-400">
            <ImageIcon size={24} />
            <span className="text-xs mt-1">Membuat...</span>
          </div>
        ) : image.url ? (
          <>
            <img src={image.url} alt={`Generated scene ${image.id + 1}`} className="w-full h-full object-cover" />
            <a 
              href={image.url} 
              download={`zerotone_${image.id + 1}.png`} 
              title="Unduh Gambar" 
              className="absolute bottom-2 right-2 p-2 bg-black/50 text-white rounded-full hover:bg-black/75 transition-colors"
            >
              <Download size={18} />
            </a>
          </>
        ) : (
          <div className="text-red-500 flex flex-col items-center text-center p-2">
            <XCircle size={24} />
            <span className="text-xs mt-1 font-medium">Gagal Membuat Gambar</span>
            <p className="text-xs mt-1 text-zinc-500 dark:text-zinc-400">{image.error}</p>
          </div>
        )}
      </div>
      
      {/* --- START: Angle Selector UI (Dropdown akan otomatis terisi 12) --- */}
      <div className="mb-3 px-1">
        <label htmlFor={`angle-select-${image.id}`} className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
          Sudut Pandang (Angle)
        </label>
        <div className="relative mt-1">
          <select 
            id={`angle-select-${image.id}`}
            value={image.angle}
            onChange={handleSelectAngle}
            disabled={isBusy || image.isLoading}
            className="w-full appearance-none bg-zinc-200 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-100 text-sm font-semibold rounded-lg py-2 px-3 pr-8 focus:ring-2 focus:ring-blue-500 transition"
          >
            {angleVariations.map(angle => (
              <option key={angle} value={angle} className="font-medium">
                {/* Ubah 'shot'/'view' jadi lebih rapi */}
                {angle.replace(/ shot| view/g, '').split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')}
              </option>
            ))}
          </select>
          <ChevronDown 
            size={16} 
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 dark:text-zinc-400 pointer-events-none" 
          />
        </div>
      </div>
      {/* --- END: Angle Selector UI --- */}

      {/* --- START: Cues UI --- */}
      <div className="space-y-2 mb-3 px-1">
        {image.isCueLoading ? (
          <div className="flex items-center text-xs text-zinc-500 dark:text-zinc-400">
            <LoaderCircle size={14} className="animate-spin mr-2" />
            Membuat arahan...
          </div>
        ) : (
          <>
            <div className="flex items-start gap-2 text-xs">
              <Film size={14} className="text-zinc-500 dark:text-zinc-400 flex-shrink-0 mt-0.5" />
              <p className="text-zinc-700 dark:text-zinc-300">
                <strong className="text-zinc-800 dark:text-zinc-100">Editing:</strong> {image.editingCue}
              </p>
            </div>
            <div className="flex items-start gap-2 text-xs">
              <Music size={14} className="text-zinc-500 dark:text-zinc-400 flex-shrink-0 mt-0.5" />
              <p className="text-zinc-700 dark:text-zinc-300">
                <strong className="text-zinc-800 dark:text-zinc-100">SFX:</strong> {image.sfxCue}
              </p>
            </div>
          </>
        )}
      </div>
      {/* --- END: Cues UI --- */}

      <div className="flex items-center gap-2 mt-auto">
        <button 
          onClick={() => onRetry(image)}
          disabled={image.isLoading}
          className="flex-1 flex items-center justify-center gap-1.5 text-sm bg-zinc-200 dark:bg-zinc-700 hover:bg-zinc-300 dark:hover:bg-zinc-600 text-zinc-800 dark:text-zinc-200 font-medium py-2 px-3 rounded-lg transition disabled:opacity-50"
        >
          <RefreshCw size={14} /> Coba Lagi
        </button>
        <button 
          onClick={() => onCopyPrompt(`prompt-${image.id}`, image.prompt)}
          title="Salin Prompt" 
          className="p-2 bg-zinc-200 dark:bg-zinc-700 hover:bg-zinc-300 dark:hover:bg-zinc-600 text-zinc-800 dark:text-zinc-200 rounded-lg transition"
        >
          {copied ? <Check size={16} className="text-green-500" /> : <Copy size={16} />}
        </button>
      </div>
    </div>
  );
};

// --- START: Modal Component ---
const RegenerateModal = ({ isOpen, onClose, onSubmit, prompt, setPrompt, isLoading }) => {
// ... (Kode RegenerateModal tidak berubah, potong untuk keringkasan) ...
    if (!isOpen) return null;
    return (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 transition-opacity duration-300">
            <div className="bg-white dark:bg-zinc-800 rounded-2xl shadow-xl p-6 w-full max-w-lg transform transition-all duration-300 scale-100">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="text-lg font-bold text-zinc-800 dark:text-zinc-100">Regenerate Gambar</h3>
                  <button onClick={onClose} className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"><X size={20}/></button>
                </div>
                <p className="text-sm text-zinc-600 dark:text-zinc-400 mb-3">
                    Edit prompt di bawah untuk mengubah gambar. Arahan editing dan SFX akan dibuat ulang berdasarkan adegan aslinya.
                </p>
                <textarea
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    rows={8}
                    className="w-full p-3 bg-zinc-100 dark:bg-zinc-700 border border-zinc-300 dark:border-zinc-600 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
                    placeholder="Masukkan prompt baru atau edit yang ada..."
                />
                <div className="flex justify-end gap-3 mt-4">
                    <button
                        onClick={onClose}
                        className="py-2 px-4 text-sm font-medium bg-zinc-200 dark:bg-zinc-600 rounded-lg hover:bg-zinc-300 dark:hover:bg-zinc-500 transition"
                    >
                        Batal
                    </button>
                    <button
                        onClick={onSubmit}
                        disabled={isLoading}
                        className="py-2 px-4 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                        {isLoading ? <LoaderCircle size={16} className="animate-spin" /> : null}
                        {isLoading ? "Membuat..." : "Generate"}
                    </button>
                </div>
            </div>
        </div>
    );
};
// --- END: Modal Component ---

export default ZeroTone;

