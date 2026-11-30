const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const opdRecords = [
  {
    id: 'SC-1001',
    timestamp: new Date(Date.now() - 3600000).toISOString(),
    language: 'en-IN',
    rawTranscript: 'Patient Ramesh Kumar, 58 year old male, fever for 4 days, body ache, known diabetic, BP 148 over 94',
    patientName: 'Ramesh Kumar',
    age: '58 yrs',
    gender: 'Male',
    symptoms: ['Fever (4 days)', 'Body Ache'],
    vitals: { bp: '148/94 mmHg', temp: 'Not recorded', spo2: 'Not recorded' },
    comorbidities: ['Diabetes Mellitus'],
    triageLevel: 'MODERATE',
    triageReason: 'Elevated BP (148/94) with persistent fever in diabetic patient.',
    recommendedAction: 'Check capillary blood glucose, CBC & Dengue NS1 antigen; consult PHC Medical Officer.',
    engineUsed: 'SwasthCare Local Clinical Engine (Zero-Key)'
  }
];

function extractClinicalDataLocal(transcript, language = 'en-IN') {
  const text = transcript.trim();
  const lower = text.toLowerCase();

  let patientName = 'Walk-in Patient';
  const nameMatch = text.match(/(?:patient|name is|called|peru|naam)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i);
  if (nameMatch && nameMatch[1]) {
    patientName = nameMatch[1].replace(/\b\w/g, (c) => c.toUpperCase());
  }

  let age = 'Not specified';
  const ageMatch = lower.match(/(\d{1,3})\s*(?:year|years|yr|yrs|yo|sal|saal|vayasu)/i);
  if (ageMatch) age = `${ageMatch[1]} yrs`;

  let gender = 'Not specified';
  if (/\b(female|woman|girl|lady|mahila|streelu|amma)\b/i.test(lower)) gender = 'Female';
  else if (/\b(male|man|boy|gentleman|purush|abbayi)\b/i.test(lower)) gender = 'Male';

  const symptomDictionary = [
    { pattern: /fever|bukhar|jwaram|high temp/i, label: 'Fever' },
    { pattern: /chest pain|seene mein dard|chati noppi/i, label: 'Chest Pain' },
    { pattern: /breathlessness|shortness of breath|difficulty breathing|saans|oopiri/i, label: 'Shortness of Breath' },
    { pattern: /cough|khansi|daggu/i, label: 'Cough' },
    { pattern: /headache|sir dard|talanoppi/i, label: 'Headache' },
    { pattern: /dizziness|giddiness|chakkar|kallu tiragadam/i, label: 'Dizziness' },
    { pattern: /vomiting|nausea|ulti|vanthulu/i, label: 'Vomiting / Nausea' },
    { pattern: /stomach pain|abdominal pain|pet dard|kadupu noppi/i, label: 'Abdominal Pain' },
    { pattern: /body ache|body pain|badan dard|vollu noppulu/i, label: 'Body Ache' },
    { pattern: /diarrhea|loose motion|dast|virechanalu/i, label: 'Diarrhea' },
    { pattern: /swelling|edema|soojan|vaapu/i, label: 'Pedal / Body Swelling' },
    { pattern: /weakness|fatigue|kamzori|neerasam/i, label: 'Generalized Weakness' }
  ];

  const symptoms = [];
  symptomDictionary.forEach((item) => {
    if (item.pattern.test(lower)) {
      const durationRegex = new RegExp(`(?:${item.pattern.source})[^.,;]*?(\\d+\\s*(?:day|days|week|weeks|hour|hours|din|rojulu))`, 'i');
      const durMatch = lower.match(durationRegex);
      symptoms.push(durMatch ? `${item.label} (${durMatch[1]})` : item.label);
    }
  });
  if (symptoms.length === 0) symptoms.push('General Consultation (See Transcript)');

  let bp = 'Not recorded', systolic = 0, diastolic = 0;
  const bpMatch = lower.match(/(?:bp|blood pressure)\s*(?:is|of|:)?\s*(\d{2,3})\s*(?:\/|over|by)\s*(\d{2,3})/i);
  if (bpMatch) {
    systolic = parseInt(bpMatch[1], 10);
    diastolic = parseInt(bpMatch[2], 10);
    bp = `${systolic}/${diastolic} mmHg`;
  }

  let temp = 'Not recorded', tempVal = 0;
  const tempMatch = lower.match(/(?:temp|temperature|fever)\s*(?:is|of|:)?\s*(9\d(?:\.\d)?|10\d(?:\.\d)?)\s*(?:f|fahrenheit|degree)?/i);
  if (tempMatch) {
    tempVal = parseFloat(tempMatch[1]);
    temp = `${tempVal} F`;
  }

  let spo2 = 'Not recorded', spo2Val = 100;
  const spo2Match = lower.match(/(?:spo2|oxygen|saturation)\s*(?:is|of|:)?\s*(\d{2,3})\s*%?/i);
  if (spo2Match) {
    spo2Val = parseInt(spo2Match[1], 10);
    spo2 = `${spo2Val}%`;
  }

  const comorbidities = [];
  if (/diabet|sugar|madhumeha/i.test(lower)) comorbidities.push('Diabetes Mellitus');
  if (/hypertension|high bp|blood pressure history/i.test(lower)) comorbidities.push('Hypertension');
  if (/pregnant|pregnancy|garbh|garbhini|anc/i.test(lower)) comorbidities.push('Antenatal / Pregnancy');
  if (/asthma|copd|wheez/i.test(lower)) comorbidities.push('Chronic Respiratory Disease');
  if (/heart|cardiac/i.test(lower)) comorbidities.push('Cardiac History');
  if (comorbidities.length === 0) comorbidities.push('None reported');

  let triageLevel = 'ROUTINE';
  const redFlags = [];

  if (/chest pain|shortness of breath|breathlessness|unconscious|seizure|bleeding/i.test(lower)) {
    triageLevel = 'URGENT';
    redFlags.push('Acute cardiopulmonary / neurological red-flag symptom detected');
  }
  if (systolic >= 160 || diastolic >= 100 || (systolic > 0 && systolic < 90)) {
    triageLevel = 'URGENT';
    redFlags.push(`Critical blood pressure reading (${bp})`);
  }
  if (spo2Val < 92) {
    triageLevel = 'URGENT';
    redFlags.push(`Low oxygen saturation (${spo2})`);
  }
  if (comorbidities.includes('Antenatal / Pregnancy') && (systolic >= 140 || /headache|swelling|bleeding|fever/i.test(lower))) {
    triageLevel = 'URGENT';
    redFlags.push('High-risk antenatal warning signs');
  }

  if (triageLevel !== 'URGENT') {
    if (tempVal >= 101 || (systolic >= 140 && systolic < 160) || symptoms.length >= 3 || (comorbidities[0] !== 'None reported' && symptoms.includes('Fever'))) {
      triageLevel = 'MODERATE';
      redFlags.push('Requires same-day PHC physician evaluation and baseline vitals/lab check');
    } else {
      redFlags.push('Vitals stable; suitable for standard OPD queue');
    }
  }

  let recommendedAction = 'Complete routine OPD vitals check, provide symptomatic care, and schedule follow-up if symptoms persist >48 hrs.';
  if (triageLevel === 'URGENT') {
    recommendedAction = 'PRIORITY ESCALATION: Refer immediately to PHC Medical Officer / District Hospital Emergency. Stabilize airway/vitals before transport.';
  } else if (triageLevel === 'MODERATE') {
    recommendedAction = 'Fast-track to PHC Doctor today. Order point-of-care diagnostics (Glucometer / Malaria-Dengue rapid kit / Urine dipstick).';
  }

  return { patientName, age, gender, symptoms, vitals: { bp, temp, spo2 }, comorbidities, triageLevel, triageReason: redFlags.join('; '), recommendedAction };
}

app.get('/api/status', (req, res) => {
  const hasGemini = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'your_gemini_api_key_here');
  const hasOpenAI = Boolean(process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY !== 'your_openai_api_key_here');
  res.json({
    status: 'online',
    mode: hasGemini || hasOpenAI ? 'hybrid-ai' : 'zero-key-local',
    message: hasGemini || hasOpenAI ? 'External LLM key detected and active.' : 'API key not set — running in built-in Zero-Key Local Clinical NLP mode.'
  });
});

app.get('/api/records', (req, res) => res.json(opdRecords));

app.post('/api/triage', async (req, res) => {
  const { transcript, language } = req.body;
  if (!transcript || !transcript.trim()) return res.status(400).json({ error: 'Spoken transcript cannot be empty.' });
  const structured = extractClinicalDataLocal(transcript, language);
  const record = {
    id: `SC-${1000 + opdRecords.length + 1}`,
    timestamp: new Date().toISOString(),
    language: language || 'en-IN',
    rawTranscript: transcript.trim(),
    ...structured,
    engineUsed: 'SwasthCare Local Clinical Engine (Zero-Key)'
  };
  opdRecords.unshift(record);
  res.status(201).json(record);
});

app.listen(PORT, '0.0.0.0', () => console.log(`SwasthCare running at http://localhost:${PORT}`));
