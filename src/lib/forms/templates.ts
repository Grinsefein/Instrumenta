import { SUBMIT_SENTINEL } from './engine.ts';
import type { FormDefinition } from './types.ts';

export function buildSeedFormDefinition(docId: string, templateId = 'form-blank'): FormDefinition {
  const now = Date.now();
  const baseTheme = {
    primaryColor: '#673AB7',
    backgroundColor: '#F0EBF8',
    bannerStyle: 'gradient' as const,
    fontFamily: 'sans' as const,
  };
  const baseSettings = {
    isQuiz: false,
    releaseMode: 'immediate' as const,
    showMissedQuestions: true,
    showCorrectAnswers: true,
    showPointValues: true,
    showProgressBar: true,
    shuffleQuestions: false,
    confirmationMessage: 'Your response has been recorded.',
    acceptingResponses: true,
    collectEmail: false,
    limitOneResponse: false,
    allowResponseEdit: false,
  };

  if (templateId === 'form-contact') {
    return {
      docId,
      schemaVersion: 1,
      description: 'Have a question or want to get in touch? Fill out the fields below and our team will reply soon.',
      theme: { ...baseTheme, primaryColor: '#673AB7', backgroundColor: '#F0EBF8' },
      settings: { ...baseSettings, collectEmail: true },
      sections: [{ id: 'sec_1', title: 'Contact Information', description: '', goToSectionId: null }],
      questions: [
        {
          id: 'q_name',
          sectionId: 'sec_1',
          type: 'short_text',
          title: 'Full name',
          description: '',
          required: true,
          shuffleOptions: false,
          validation: { kind: 'length', min: 2, max: 100 },
        },
        {
          id: 'q_email',
          sectionId: 'sec_1',
          type: 'short_text',
          title: 'Email address',
          description: '',
          required: true,
          shuffleOptions: false,
          validation: { kind: 'email', errorMessage: 'Please enter a valid email address.' },
        },
        {
          id: 'q_topic',
          sectionId: 'sec_1',
          type: 'dropdown',
          title: 'How can we help?',
          description: '',
          required: true,
          shuffleOptions: false,
          options: [
            { id: 'opt_1', label: 'General inquiry' },
            { id: 'opt_2', label: 'Product feedback' },
            { id: 'opt_3', label: 'Partnership' },
            { id: 'opt_4', label: 'Support request' },
          ],
        },
        {
          id: 'q_channels',
          sectionId: 'sec_1',
          type: 'checkboxes',
          title: 'Preferred contact method',
          description: 'Select all that apply.',
          required: false,
          shuffleOptions: false,
          options: [
            { id: 'ch_1', label: 'Email' },
            { id: 'ch_2', label: 'Phone call' },
            { id: 'ch_3', label: 'Video meeting' },
          ],
        },
        {
          id: 'q_msg',
          sectionId: 'sec_1',
          type: 'paragraph',
          title: 'Comments or message',
          description: '',
          required: true,
          shuffleOptions: false,
        },
      ],
      linkedSheetId: null,
      updatedAt: now,
    };
  }

  if (templateId === 'form-rsvp') {
    return {
      docId,
      schemaVersion: 1,
      description: 'Annual Product Summit · Thursday, May 14 · 6:00 PM at Harbor Studio. Please respond by May 1.',
      theme: { ...baseTheme, primaryColor: '#009688', backgroundColor: '#E0F2F1', bannerStyle: 'geometric' },
      settings: {
        ...baseSettings,
        confirmationMessage: 'Thanks for your RSVP! We have saved your response.',
      },
      sections: [
        { id: 'sec_1', title: 'Attendance', description: 'Let us know if you can join us.', goToSectionId: null },
        { id: 'sec_details', title: 'Event Preferences', description: 'Help us plan seating, sessions, and catering.', goToSectionId: SUBMIT_SENTINEL },
        { id: 'sec_decline', title: 'Sorry you cannot make it', description: 'We will share the recording and summary deck afterwards.', goToSectionId: SUBMIT_SENTINEL },
      ],
      questions: [
        {
          id: 'q_guest',
          sectionId: 'sec_1',
          type: 'short_text',
          title: 'Your name',
          description: '',
          required: true,
          shuffleOptions: false,
        },
        {
          id: 'q_attending',
          sectionId: 'sec_1',
          type: 'multiple_choice',
          title: 'Can you attend?',
          description: '',
          required: true,
          shuffleOptions: false,
          options: [
            { id: 'rsvp_yes', label: 'Yes, I will be there', goToSectionId: 'sec_details' },
            { id: 'rsvp_no', label: 'Sorry, cannot make it', goToSectionId: 'sec_decline' },
          ],
        },
        {
          id: 'q_guests_count',
          sectionId: 'sec_details',
          type: 'short_text',
          title: 'Total guests (including you)',
          description: 'Enter a number from 1 to 5.',
          required: true,
          shuffleOptions: false,
          validation: { kind: 'integer', min: 1, max: 5, errorMessage: 'Enter a whole number between 1 and 5.' },
        },
        {
          id: 'q_arrival',
          sectionId: 'sec_details',
          type: 'time',
          title: 'Estimated arrival time',
          description: '',
          required: false,
          shuffleOptions: false,
        },
        {
          id: 'q_diet',
          sectionId: 'sec_details',
          type: 'checkboxes',
          title: 'Dietary preferences',
          description: '',
          required: false,
          shuffleOptions: false,
          options: [
            { id: 'd_1', label: 'None' },
            { id: 'd_2', label: 'Vegetarian' },
            { id: 'd_3', label: 'Vegan' },
            { id: 'd_4', label: 'Gluten-free' },
          ],
        },
        {
          id: 'q_note',
          sectionId: 'sec_decline',
          type: 'paragraph',
          title: 'Anything you would like us to cover in the recap?',
          description: '',
          required: false,
          shuffleOptions: false,
        },
      ],
      linkedSheetId: null,
      updatedAt: now,
    };
  }

  if (templateId === 'form-feedback') {
    return {
      docId,
      schemaVersion: 1,
      description: 'Takes less than 2 minutes. Your candid input helps shape our next release.',
      theme: { ...baseTheme, primaryColor: '#3F51B5', backgroundColor: '#ECEFF8', bannerStyle: 'solid' },
      settings: {
        ...baseSettings,
        confirmationMessage: 'Thank you for sharing your feedback with us!',
      },
      sections: [{ id: 'sec_1', title: 'Product Feedback', description: '', goToSectionId: null }],
      questions: [
        {
          id: 'q_nps',
          sectionId: 'sec_1',
          type: 'linear_scale',
          title: 'How satisfied are you with the workspace overall?',
          description: '',
          required: true,
          shuffleOptions: false,
          scaleMin: 1,
          scaleMax: 5,
          scaleMinLabel: 'Very unsatisfied',
          scaleMaxLabel: 'Very satisfied',
        },
        {
          id: 'q_grid',
          sectionId: 'sec_1',
          type: 'mc_grid',
          title: 'Rate each part of your experience',
          description: '',
          required: true,
          shuffleOptions: false,
          gridRows: ['Docs', 'Sheets', 'Slides', 'Forms'],
          gridColumns: ['Needs work', 'Good', 'Great'],
        },
        {
          id: 'q_features',
          sectionId: 'sec_1',
          type: 'checkbox_grid',
          title: 'Which features do you use weekly?',
          description: '',
          required: false,
          shuffleOptions: false,
          gridRows: ['Editing', 'Sharing', 'Exporting'],
          gridColumns: ['Desktop', 'Mobile'],
        },
        {
          id: 'q_improve',
          sectionId: 'sec_1',
          type: 'paragraph',
          title: 'What is one thing we should improve next?',
          description: '',
          required: false,
          shuffleOptions: false,
        },
      ],
      linkedSheetId: null,
      updatedAt: now,
    };
  }

  if (templateId === 'form-quiz') {
    return {
      docId,
      schemaVersion: 1,
      description: 'Short graded check-in covering collaborative workflows and web fundamentals.',
      theme: { ...baseTheme, primaryColor: '#673AB7', backgroundColor: '#F0EBF8', bannerStyle: 'gradient' },
      settings: {
        ...baseSettings,
        isQuiz: true,
        releaseMode: 'immediate',
        showMissedQuestions: true,
        showCorrectAnswers: true,
        showPointValues: true,
        confirmationMessage: 'Quiz submitted! Review your score and feedback below.',
      },
      sections: [{ id: 'sec_1', title: 'Pop Quiz', description: 'Answer each question carefully.', goToSectionId: null }],
      questions: [
        {
          id: 'q_quiz_1',
          sectionId: 'sec_1',
          type: 'multiple_choice',
          title: 'Which spreadsheet function calculates the arithmetic mean of a range?',
          description: '',
          required: true,
          shuffleOptions: true,
          options: [
            { id: 'qz1_a', label: 'SUM' },
            { id: 'qz1_b', label: 'AVERAGE' },
            { id: 'qz1_c', label: 'COUNT' },
            { id: 'qz1_d', label: 'INDEX' },
          ],
          quiz: {
            points: 10,
            correctAnswers: ['AVERAGE'],
            feedbackCorrect: 'Spot on! AVERAGE adds all numeric values and divides by the count.',
            feedbackIncorrect: 'Try AVERAGE(range) to compute the mean value.',
          },
        },
        {
          id: 'q_quiz_2',
          sectionId: 'sec_1',
          type: 'checkboxes',
          title: 'Select all HTTP methods typically used for reading or updating records:',
          description: 'Select both valid options.',
          required: true,
          shuffleOptions: false,
          options: [
            { id: 'qz2_a', label: 'GET' },
            { id: 'qz2_b', label: 'PATCH' },
            { id: 'qz2_c', label: 'DRAW' },
          ],
          quiz: {
            points: 10,
            correctAnswers: ['GET', 'PATCH'],
            feedbackCorrect: 'Correct! GET reads resources and PATCH applies partial updates.',
            feedbackIncorrect: 'GET and PATCH are the standard HTTP methods here.',
          },
        },
        {
          id: 'q_quiz_3',
          sectionId: 'sec_1',
          type: 'short_text',
          title: 'What two-letter acronym stands for Comma-Separated Values?',
          description: 'Type the acronym (case-insensitive).',
          required: true,
          shuffleOptions: false,
          quiz: {
            points: 5,
            correctAnswers: ['CSV'],
            feedbackCorrect: 'Nice work!',
            feedbackIncorrect: 'Expected answer: CSV (actually 3 letters, good catch!).',
          },
        },
        {
          id: 'q_quiz_4',
          sectionId: 'sec_1',
          type: 'paragraph',
          title: 'Briefly describe one shortcut or workflow you want to learn next.',
          description: 'Manually reviewed after submission.',
          required: false,
          shuffleOptions: false,
          quiz: {
            points: 5,
            correctAnswers: [],
          },
        },
      ],
      linkedSheetId: null,
      updatedAt: now,
    };
  }

  // Default blank form
  return {
    docId,
    schemaVersion: 1,
    description: '',
    theme: baseTheme,
    settings: baseSettings,
    sections: [{ id: 'sec_1', title: 'Untitled section', description: '', goToSectionId: null }],
    questions: [
      {
        id: 'q_initial',
        sectionId: 'sec_1',
        type: 'multiple_choice',
        title: 'Untitled question',
        description: '',
        required: false,
        shuffleOptions: false,
        options: [{ id: 'opt_1', label: 'Option 1' }],
      },
    ],
    linkedSheetId: null,
    updatedAt: now,
  };
}
