# Language, voice and low-literacy UI design for AidCare (Nigerian context)

Scope: typography for Yorùbá, Hausa and Igbo; text expansion; the language picker; evidence on icons, pictograms and audio for low-literacy users; voice input UX (record states, transcripts, mic errors, noise); African-language ASR and TTS vendors; read-aloud controls. Research done 2026-11-26. About 16 searches and fetches. Several primary pages failed to fetch: the Google NBU Voice Playbook, the Google Africa fonts blog and the r12a Hausa page. Their findings below come from search-result snippets and are marked as such.

## 1. Typefaces for Yorùbá tone marks, under-dots and Hausa hooked letters at small sizes on Android

### Takeaway
Misplaced or detached diacritics are almost always caused by the font, not the platform. The worst case is a font that lacks the combining marks, so the mark falls back to a different font. Inter and Google Sans both list Hausa and Igbo support on Google Fonts. AidCare should self-host one font with full African Latin coverage (Inter or Noto Sans), test the exact strings at 14 to 16px on a real low-end Android phone, and normalize all text to NFC.

### Cited Findings
- On Google Fonts, Inter's specimen lists Hausa and Igbo among the 1007 languages it supports. It is a variable font "carefully crafted & designed for computer screens". — [Google Fonts: Inter glyphs](https://fonts.google.com/specimen/Inter/glyphs)
- Google Sans on Google Fonts also lists Hausa and Igbo (834 languages). — [Google Fonts: Google Sans](https://fonts.google.com/specimen/Google%2BSans/glyphs)
- An informal third-party check (one author, 2026) reports that Inter supports the naira sign (₦) and the Yorùbá letters ẹ, ọ and ṣ. This is not a systematic test. — [kenoalordiah.com](https://kenoalordiah.com/blog/best-google-fonts)
- Danfo, an Afrotype display face on Google Fonts inspired by Lagos bus lettering, says it covers the Google Latin Core, Plus, Vietnamese and African character sets, including Hausa, Yorùbá and Igbo. It is a display face, not body text. — [Afrotype: Danfo](https://www.afrotype.com/danfo)
- Noto Sans covers Latin, Greek and Cyrillic and is based on Droid Sans and Open Sans. The snippet does not confirm the hooked letters ɓ ɗ ƙ. — [Wikipedia: Noto fonts](https://en.wikipedia.org/wiki/Noto_fonts)
- Font Squirrel lists Hausa-capable fonts including Andika, Arimo and Charis SIL. Andika is SIL's font designed for literacy. — [Font Squirrel: Hausa fonts](https://www.fontsquirrel.com/fonts/list/language/hausa)
- Google says it worked on "giving African languages more Latin font choices". The page failed to fetch, so the details are unverified. — [Google Africa blog](https://blog.google/intl/en-africa/products/connect-communicate/giving-african-languages-more-latin/)
- Yorùbá letters with a dot below plus a tone mark are built as combining sequences. They can misalign when copied between apps: Ẹ́ pasted from Word into Excel showed as "Ẹ'". Doug Ewell, on the Unicode list, said it is "almost always a font problem". He reported Segoe UI rendering all E/O + dot-below + acute/grave combinations almost perfectly. — [Unicode mailing list, 2015](https://corp.unicode.org/pipermail/unicode/2015-April/001488.html)
- Another Unicode-list reply and a Language Log update also blame misplaced dot-below marks on the font. Some fonts place the dot wrongly in ways the renderer cannot fix. — [Unicode list reply](https://www.unicode.org/mail-arch/unicode-ml/y2015-m04/0009.html); [Language Log](https://languagelog.ldc.upenn.edu/nll/?p=915)
- When the primary font lacks the combining diacritics, browsers fall back to another font for the mark, and "a diacritic from one font on a base character from another hardly ever looks right". — [Mozilla Bugzilla 2023126](https://bugzilla.mozilla.org/show_bug.cgi?id=2023126)
- A Firefox bug reports broken rendering when the text's Unicode normalization form does not match what the font expects (dot below as a combining mark). It is most visible on "e". The reporter says Safari has the same issue. — [Mozilla Bugzilla 1167071](https://bugzilla.mozilla.org/show_bug.cgi?id=1167071)
- Older Droid fonts and Noto Mono misplaced combining diacritics on Linux. The advice was to use the newer Noto packages instead. — [Ubuntu bug list](https://lists.ubuntu.com/archives/foundations-bugs/2016-May/282935.html)

### Inferences
- Recommendation: self-host a single family (Inter, or Noto Sans, whose Latin set is Google's reference for Android) with the full Latin subset. Do not use a Google Fonts `latin`-only subset, which can strip ẹ ọ ṣ ɓ ɗ ƙ and combining marks and trigger per-glyph fallback.
- Yorùbá ẹ́ ẹ̀ ọ́ ọ̀ (and ṣ with tone marks on neighbouring vowels) have no single precomposed code point. They are always base + U+0323 + U+0301/U+0300. This is standard Unicode knowledge and was not verified in a fetched source here. So the font must have correct mark-to-base and mark-to-mark (GPOS) positioning, and NFC normalization of LLM output and stored strings matters.
- Use line-height of at least 1.4 to 1.5 for body text so stacked marks (accent above, dot below) don't collide with the lines above and below. Avoid `overflow:hidden` on single-line labels and chips, which clips tone marks.
- Run a test matrix on real low-end Android (Chrome WebView and system font) at 14, 16 and 18px: "Ẹ̀ ẹ́ Ọ̀ ọ́ ṣ ń" (Yorùbá), "ɓ Ɓ ɗ Ɗ ƙ Ƙ ƴ 'y" (Hausa), "ị ọ ụ ṅ" plus tone marks (Igbo), and ₦.
- Andika and Charis SIL (SIL) are a strong fallback if Inter shows problems. They are designed for literacy and African orthographies.

### Gaps
- I found no published test of Noto Sans versus Inter rendering Yorùbá stacked diacritics on Android at small sizes. AidCare needs its own device test.
- The Google Africa fonts blog and r12a's Hausa orthography page did not fetch (one returned 404). I could not get fetched confirmation of Noto Sans coverage of ɓ ɗ ƙ ƴ.

## 2. Text expansion, layout and language-picker best practice

### Takeaway
Show language names as endonyms (Yorùbá, Hausa, Igbo, Naijá or Pidgin, English). Never use flags. A flag marks a country, and all five languages are Nigerian. Put the picker on the first screen, before sign-in, so no one has to read English to change it. I found no published expansion ratios for these languages, so design for longer strings.

### Cited Findings
- Flags represent countries, not languages. Some languages are dominant in several countries and some countries have several official languages. — [SimpleLocalize: flags](https://simplelocalize.io/blog/posts/flags-as-language-in-language-selector/); [Localize: flag icons](https://localizejs.com/articles/why-using-flag-icons-can-confuse-your-users)
- The US Web Design System language-selector pattern rejects flags for the same reason. — [USWDS Select a language](https://designsystem.digital.gov/patterns/select-a-language/two-languages/)
- Best practice is to write each language name in that language ("in the spelling of the original language, not in the language of the host site"). — [Smartling](https://www.smartling.com/blog/language-selector-best-practices); [Smashing Magazine](https://smashingmagazine.com/2022/05/designing-better-language-selector)
- A secondhand claim says W3C internationalization guidance advises against flag icons for languages. I did not fetch the W3C document. — [SimpleLocalize](https://simplelocalize.io/blog/posts/language-selector-best-practices/)
- Google's NBU Voice Playbook says users switch languages mid-sentence and that voice should support that. This is from search snippets because the page failed to fetch. — [Google NBU Voice Playbook](https://blog.google/technology/next-billion-users/voice-users-playbook/)

### Inferences
- Use one row per language with its endonym in large text, plus a play button that speaks the language's name and a short greeting. That way a non-reader can pick by ear. This is consistent with Medhi et al.'s voice-annotation finding (section 3).
- Keep the picker reachable on every screen through a persistent globe or "language" icon with the current endonym. Don't hide it in settings.
- Keep the UI language separate from the spoken-input language. Add a "Mixed / Code-switch" option, since code-switching is normal (NBU playbook) and AidCare already supports mixed voice.
- Allow about 30 to 40% more width for strings than English, which is a generic i18n rule of thumb rather than a measured ratio for these languages. Wrap buttons to two lines instead of truncating, and avoid fixed-width pills.
- Pidgin has no single standard spelling. Have Pidgin copy written by native writers and keep it consistent through a glossary.

### Gaps
- I found no measured text-expansion ratios for Hausa, Yorùbá, Igbo or Pidgin relative to English.
- I fetched no W3C Internationalization primary source.

## 3. Evidence on icon+label, pictograms and audio prompts for low-literacy users

### Takeaway
The strongest evidence (Medhi et al., India, Kenya, the Philippines and South Africa) is that non-text interfaces with graphics, voice annotations and local language greatly outperform text-only ones. But deep menus hurt low-literacy users even when the UI has no text. Pictograms fail unless they are tested with the community. Audio works for simple content, while text conveys complex information better. So AidCare should pair icons with short labels and an optional audio playback control, keep navigation flat, and test pictograms with Nigerian CHWs.

### Cited Findings
- Medhi, Sagar and Toyama (2007) found that "text-free designs are strongly preferred over standard text-based interfaces" by illiterate users in Bangalore slums. The work confirms the value of semi-abstracted graphics and voice feedback. — [Microsoft Research](https://www.microsoft.com/en-us/research/?p=160568); [PDF](https://courses.cs.washington.edu/courses/cse490c/18au/readings/medhi-2007.pdf)
- Medhi et al. (ToCHI) tested 90 low-literacy subjects in India, Kenya, the Philippines and South Africa. Non-text interfaces greatly outperformed text ones. The authors recommend graphical cues, voice annotations and local-language support, and advise avoiding complex navigation and inputs. In their study, the spoken dialog system had lower task completion. — [Medhi et al. ToCHI](https://www.microsoft.com/en-us/research/wp-content/uploads/2016/02/ToCHI2711_Medhi.pdf)
- Follow-up work (CHI 2013, 60 participants) found that textual literacy correlates with Raven's test scores. Both predict how well people navigate UI hierarchies "even when the UI is text-free". — [MSR project: UIs for low-literate users](https://www.microsoft.com/en-us/research/project/uis-low-literate-users/)
- Low-literacy adults found many common medication-label pictographs hard to understand. Pictograms need to be designed for and validated with the community. — [PMC4930855](https://pmc.ncbi.nlm.nih.gov/articles/PMC4930855)
- Medic Mobile's Nepal CHW tool for low literacy used mostly numeric text and short, standard syntax. It was co-designed with CHWs over two rounds of field testing. Pairing lower-literacy and higher-literacy CHWs helped. — [Comminit / UNESCO-Pearson case](https://files.comminit.com/node/9512981)
- Google NBU recommends that voice be easy to find: one tap at most. Long text should be split into short sentences when read aloud. Major problems are misrecognition and accents, plus users worrying about seeming uneducated and fearing being overheard. This is from snippets. — [Google NBU Voice Playbook](https://blog.google/technology/next-billion-users/voice-users-playbook/)
- A 2025 JMIR study found text more effective than audio for complex health information. Audio suits easier content, and common, high-frequency words improved audio retention. — [JMIR 2025 e69772](https://www.jmir.org/2025/1/e69772)
- A 2024 South African app with audio instructions in English and Setswana was used successfully by caregivers. — [DeLeo et al. mHealth 2024](https://repository.up.ac.za/bitstream/2263/97320/1/DeLeo_mHealth_2024.pdf)
- Noora Health delivers "bite-sized, condition-specific" content kernels as text, audio or video in local languages, with WhatsApp follow-up. — [Agency Fund: Noora Health](https://agencyfund.notion.site/Noora-Health-1506311d558d80558abbefba630f9987); [MIT Solve](https://solve.mit.edu/solutions/100527)

### Inferences
- Use icons with text labels, never icons alone. Low-literacy CHWs can usually read some text, and AidCare's clinical meaning has to be unambiguous.
- Use color, icon and word together for urgency (for example a red alarm icon plus "Go to hospital now"), so no single channel carries the meaning.
- Keep the hierarchy flat: one main action per screen, linear guided steps, and a visible Back.
- Use numbers and short words. Put the referral decision first, and show detail only when asked.
- Use AidCare's audio for short summaries and next steps, and keep text for full clinical detail (consistent with the JMIR finding).

### Gaps
- I found no Nigeria-specific CHI, ICTD or COMPASS study of icon comprehension among CHEWs.
- I found no Medic or CHT published icon library guidance; the docs were not searched in depth.

## 4. Voice input UX: record and stop states, timers, editable transcripts, mic errors, ASR failure, noise; African-language voice vendors

### Takeaway
Ask for the mic only when the user taps the record button. Check the permission state first. If access was denied, show a screen explaining how to re-enable it, and always offer typing as a fallback. Transcripts must be editable, because users fall back to the keyboard to fix dictation. Nigerian-language ASR is now available commercially (Intron Sahara, Google Voice Search and Gboard), and code-switch support is emerging. AidCare should still expect misrecognition and design for review.

### Cited Findings
- The Permissions API reports the mic state ("prompt", "granted", "denied") before getUserMedia is called, so the UI can adapt. Browser support varies. — [web.dev: Recording audio](https://web.dev/articles/media-recording-audio)
- If access was denied, show where in the browser to re-allow it. A macOS Chrome "Permission denied by system" error needs an OS-settings message instead. — [web.dev](https://web.dev/media-recording-audio)
- Chrome's new `<usermedia>` element adds a recovery flow for previously denied access. Google Meet reported 17% less "mic not working" feedback and 131% more successful permission recovery. A normal button is the fallback where the element isn't supported. — [Chrome Developers blog](https://developer.chrome.com/blog/usermedia-html-element)
- Asking for permission from a prerequisite screen with an "Allow access" button, then showing a separate denied screen with recovery steps, is a common pattern. — [Medium / Glimpse](https://medium.com/joinglimpse/how-to-build-beautiful-camera-microphone-permission-checking-for-websites-e6a08415fa76); [CometChat docs](https://www.cometchat.com/docs/calls/javascript/permissions-handling)
- Some contexts fail silently with "permission denied" without ever showing a prompt. Treat this as a setup problem, not a user refusal. — [Chromium extensions group](https://groups.google.com/a/chromium.org/g/chromium-extensions/c/V09VMCLzvWM)
- In NN/g's assistant study, voice input was mostly transcribed correctly, except for names. The systems struggled with non-native speakers. — [NN/g: intelligent assistant usability](https://www.nngroup.com/articles/intelligent-assistant-usability/)
- Editing dictated text is a major challenge. Users typically fall back to the keyboard to review and edit it. Filtering colloquial filler words cut 27.3% of editing tasks (UIST 2021). — [SmartEdit UIST 2021](https://pi.cs.tsinghua.edu.cn/wp-content/uploads/2021/11/Just-Speak-It-Minimize-UIST_SmartEdit_.pdf); [arXiv 2401.10838](https://www.arxiv.org/pdf/2401.10838)
- The NBU playbook says to allow for pauses to breathe and think, and for mid-sentence language switching (snippet). — [Google NBU Voice Playbook](https://blog.google/technology/next-billion-users/voice-users-playbook/)
- Intron (Lagos) Sahara expanded to 57 languages in March 2026, adding Hausa, Yorùbá, Igbo and Pidgin. The company claims more than 500 African accents. It released a Swahili-English code-switch model and Hausa TTS, with Yorùbá and Hausa bilingual models in development. These are company claims and its benchmarks are self-reported. — [TechCabal, Mar 2026](https://techcabal.com/2026/03/05/intron-expands-sahara-to-57-languages/); [Techpoint](https://techpoint.africa/insight/intron-expands-voice-ai/)
- Intron was trained on 3.5M clips (16,000 hours) from more than 18,000 contributors (2024 figures). — [TechCrunch 2024](https://techcrunch.com/2024/07/25/intron-health-raises-1-6m-pre-seed)
- Intron published the NigBench-MAMAI speech QA dataset (maternal health, Nigerian languages, gated access). — [Hugging Face](https://huggingface.co/datasets/intronhealth/NigBench-MAMAI-Speech-QA)
- In October 2024, Google added Yorùbá, Hausa, Igbo and Nigerian Pidgin to Voice Search and Gboard talk-to-type. In March 2026, AI Overviews and AI Mode added Yorùbá and Hausa with voice input, but not Igbo or Pidgin. — [Techpoint 2024](https://techpoint.africa/2024/10/29/google-hausa-igbo-yoruba-search/); [TechCabal Mar 2026](https://techcabal.com/2026/03/05/google-introduces-yoruba-and-hausa-to-search-features/)
- Gemini Live supports 40+ languages and mixing of 45+, but I found no confirmation that it covers Nigerian languages. — [Google blog](https://blog.google/products/gemini/gemini-live-extensions-language-expansion/)
- PATH and Viamo's CHEWA trial (started June 2025) tests a toll-free voice GenAI hotline for CHEWs in Kano and Oyo. It works from basic phones with no internet. A medical panel reviews transcripts the same day, within the hour, and calls the CHEW back when a response is flagged. The target is about 100 CHEWs and about 3,000 encounters. The announcement does not specify languages. — [PATH press release](https://www.path.org/our-impact/media-center/new-trial-in-nigeria-evaluates-voice-based-hotline-that-connects-rural-health-care-workers-to-the-power-of-generative-ai/); [PATH resource](https://www.path.org/our-impact/resources/chewa-evaluating-the-impact-of-an-llm-enabled-virtual-voice-assistant-on-community-health-extension-workers-decision-making-and-patient-safety/)

### Inferences
- **Record button states** (derived; no source gives a spec):
  - Idle: a large mic button with the label "Tap to speak", in the user's language.
  - Requesting: a spinner with "Allow microphone".
  - Recording: the button turns into a red Stop square, with a pulsing level meter, an elapsed timer (mm:ss) and a "Listening…" label. Allow a soft maximum of about 2 to 3 minutes with a warning.
  - Processing: "Writing down what you said…".
  - Review: an editable transcript.
  - Error: a plain-language reason plus two buttons, "Try again" and "Type instead".
- Use tap-to-start and tap-to-stop, not hold-to-talk. Holding is hard for long symptom descriptions and while also handling a patient. Allow pause and resume.
- **Transcript review:**
  - Show the transcript as editable text with "Is this right?" and Edit, Re-record and Continue options.
  - Keep a play-back control for the CHW's own recording.
  - Flag low-confidence words if the ASR returns confidences.
  - Never send to triage without showing the transcript.
  - CHEWA's human transcript review is a useful precedent for clinical safety logging.
- **Noise:** show a live input-level meter so users can see they are being heard. Detect very low or clipped audio and suggest moving closer or to a quieter spot. Mask spoken patient names or skip them (names are the classic ASR failure, per NN/g).
- **Privacy:** NBU reports that users fear being overheard. Offer typing and a discreet mode, and say plainly when audio is stored or sent.

### Gaps
- I found no independent WER benchmarks comparing Intron, Google and others on Nigerian code-switched clinical speech. AidCare's own CodeSwitch benchmark is the best evidence available.
- I found no Lelapa AI product information for Nigerian languages. Lelapa is South Africa-focused and was not researched in depth.
- I found no NN/g article specific to transcript-review UX.

## 5. Read-aloud (TTS) controls: no autoplay, one at a time; Nigerian TTS options

### Takeaway
Read-aloud should always be started by the user, with one clear play/stop control per content block. Only one item should play at a time: starting another stops the current one. Use short sentences, because NBU and JMIR evidence favours short, simple spoken content. Nigerian-language TTS exists commercially (Spitch, Intron Hausa TTS) and as open-source models (YarnGPT, 9jaLingo, often under non-commercial licences).

### Cited Findings
- NBU advises splitting long text into shorter sentences when reading aloud, so the output is "simpler and easier to digest" (snippet). — [Google NBU Voice Playbook](https://blog.google/technology/next-billion-users/voice-users-playbook/)
- Audio retention improves with high-frequency, common words. Text is better than audio for complex information. — [JMIR 2025](https://www.jmir.org/2025/1/e69772)
- Spitch (Nigeria) supported Yorùbá, Igbo, Hausa and Nigerian-accented English, with Pidgin planned. The interview is undated, so Pidgin's current status is unconfirmed. — [TheCable interview](https://thecable.ng/interview-we-can-keep-nigerias-endangered-languages-alive-through-ai-says-temi-babalola)
- YarnGPT is open source and offers Yorùbá, Igbo and Hausa voices. The YarnGPT-local card is licensed CC-BY-NC-SA-4.0, which is non-commercial. — [YarnGPT2 on Hugging Face](https://huggingface.co/saheedniyi/YarnGPT2); [PyPI yarngpt](https://pypi.org/project/yarngpt/0.1.9/)
- 9jaLingo TTS-2 supports Hausa, Igbo, Yorùbá, Pidgin (`pcm`) and Nigerian English (`en_NG`). — [PyPI naijalingo-tts-2](https://pypi.org/project/naijalingo-tts-2/0.1.1/)
- Intron released its first local-language TTS model, in Hausa, in 2026. — [TechCabal](https://techcabal.com/2026/03/05/intron-expands-sahara-to-57-languages/)
- There is NeurIPS 2025 work on accent-aware TTS for Nigerian English. — [NeurIPS 2025](https://nips.cc/virtual/2025/133733)

### Inferences
- Never autoplay. WCAG 1.4.2 (audio control) and browser autoplay policies both point this way. Autoplay also embarrasses users in shared clinic spaces, given the overhearing concern NBU reports.
- One player at a time: a global audio manager stops any current playback when a new one starts. The button shows Play, then Loading, then Stop, with a progress indicator. Stop must be one tap.
- Offer a speed control (0.75x and 1x) and a "Repeat" option. Repeating is common with low-literacy listeners.
- Read the clinical result in a fixed order: urgency, then action, then reasons. Hold sentences to about 15 words at most.
- Tone-marked Yorùbá input produces better TTS pronunciation. Unmarked Yorùbá is ambiguous, so keep diacritics in generated text and NFC-normalize it before TTS.
- If no TTS voice exists for the selected language, say so and offer English or Pidgin. Don't read Hausa text with an English voice.

### Gaps
- I found no evaluated, production-grade TTS quality data (MOS scores) for Igbo or Pidgin from independent sources.
- I found no published study of read-aloud UX specifically with Nigerian CHWs.
