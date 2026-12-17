import { env } from '../../config/env.js';

/**
 * The privacy policy, terms and account deletion page, written once and shown both in the app and on the web.
 * Every statement here must stay true to what the code does; change both together.
 */

export type LegalSection = { heading: string; paragraphs: string[]; bullets?: string[] };
export type LegalDocument = { slug: LegalSlug; title: string; updatedOn: string; summary: string; sections: LegalSection[] };
export type LegalSlug = 'privacy' | 'terms' | 'delete-account';

const updatedOn = '2026-12-17';

function contact() {
  return env.SUPPORT_EMAIL ? `email ${env.SUPPORT_EMAIL}` : 'use the contact details in the app’s About page';
}

function privacy(): LegalDocument {
  return {
    slug: 'privacy',
    title: 'Privacy Policy',
    updatedOn,
    summary: `Wealth Journal is run by ${env.OPERATOR_NAME}. This policy explains what we collect, why, who we share it with, and the choices you have. We do not sell your data, show ads or track you across other apps.`,
    sections: [
      {
        heading: 'What we collect',
        paragraphs: ['Only what you give us and what the app needs to work:'],
        bullets: [
          'Account details: your name, email address and password. Your password is stored only as a scrambled hash, so nobody, including us, can read it.',
          'Your profile picture or the avatar you choose, if any.',
          'The financial records you enter: assets, their values over time, liabilities, payments, goals and notes.',
          'Challenges you start or join, and your net worth on the day a challenge starts, so your growth can be measured.',
          'Your settings, such as your base currency and appearance.',
          'A notification address for each phone where you allow challenge notifications.',
        ],
      },
      {
        heading: 'What we do not collect',
        paragraphs: ['We do not access your bank accounts, contacts, location or other apps. The figures in Wealth Journal are only those you type in yourself. We do not use advertising or analytics trackers.'],
      },
      {
        heading: 'Why we use it',
        paragraphs: ['We use your information only to run the app for you: to sign you in, work out your net worth and its history, show your goals and challenges, send the reminders and notifications you switch on, and let you export or delete your data. We rely on your agreement to our Terms to provide this service, and on your consent for notifications, which you can withdraw in the app at any time.'],
      },
      {
        heading: 'What other people can see',
        paragraphs: ['Your records are private. When you take part in a challenge, the other people in it see only your name, your picture and whether and when you reached the goal. They never see your amounts, your net worth or your progress. In featured challenges that anyone can join, others see only how many people have joined and reached the goal, not who.'],
      },
      {
        heading: 'Who we share it with',
        paragraphs: ['We share data only with services that help run the app, and only what each one needs:'],
        bullets: [
          'Our hosting provider, which stores the database and runs the server.',
          'Expo, which delivers notifications to your phone. It receives the notification text and your phone’s notification address, never your amounts.',
          'Our email provider, which sends password reset codes to your email address.',
          'Frankfurter, a public exchange rate service. We ask it only for currency rates; it never receives anything about you.',
        ],
      },
      {
        heading: 'Where it is stored and how it is protected',
        paragraphs: ['Your data is stored on our server and sent between it and the app over an encrypted connection. On your phone, your sign-in is kept in the phone’s secure storage. Signing out, changing your password or signing out everywhere ends your sessions on other devices and stops their notifications. No system is perfectly secure, so please use a strong password that you use nowhere else.'],
      },
      {
        heading: 'How long we keep it',
        paragraphs: ['We keep your data for as long as you have an account. When you delete your account, your profile and every record in it are deleted from our database straight away. Copies may remain in our backups for a short time until those backups are replaced.'],
      },
      {
        heading: 'Your rights',
        paragraphs: ['Under the Nigeria Data Protection Act 2023 and similar laws, you can:'],
        bullets: [
          'See and correct your information, which you can do directly in the app.',
          'Take a copy of all of it, from Me → Your data → Export your data.',
          'Delete your account and all of your data, from Me → Your data → Delete account.',
          'Withdraw consent for notifications, in Me → Notifications.',
          `Ask us anything about your data or raise a concern: ${contact()}. You can also complain to the Nigeria Data Protection Commission.`,
        ],
      },
      {
        heading: 'Children',
        paragraphs: ['Wealth Journal is for adults. You must be 18 or older to create an account.'],
      },
      {
        heading: 'Changes to this policy',
        paragraphs: ['If we change this policy, we will update the date above and, for important changes, tell you in the app before they take effect.'],
      },
    ],
  };
}

function terms(): LegalDocument {
  return {
    slug: 'terms',
    title: 'Terms of Use',
    updatedOn,
    summary: `These terms are an agreement between you and ${env.OPERATOR_NAME}, who run Wealth Journal. By creating an account you accept them, so please read them.`,
    sections: [
      {
        heading: 'Who can use Wealth Journal',
        paragraphs: ['You must be at least 18 years old and able to enter into an agreement. You may have one personal account, and you are responsible for keeping your password safe and for everything done with your account.'],
      },
      {
        heading: 'What Wealth Journal is, and is not',
        paragraphs: ['Wealth Journal is a personal record-keeping tool. It adds up the values you enter so you can follow your net worth and goals. It does not hold money, make payments, give loans or connect to your bank.', 'Nothing in the app is financial, investment, tax or legal advice. Values, totals, charts and exchange rates are estimates based on what you enter and on public reference rates, and may be inaccurate. Make important decisions with a qualified adviser.'],
      },
      {
        heading: 'Your records',
        paragraphs: ['You own the information you enter. You give us permission to store and process it only to provide the app to you, as described in our Privacy Policy. You are responsible for keeping it accurate, and you can export or delete it at any time.'],
      },
      {
        heading: 'Challenges',
        paragraphs: ['Challenges are friendly competitions for motivation. They have no prizes, money or rewards, and winning gives you nothing but bragging rights.', 'Because everyone enters their own figures, we cannot check them. Play fair: do not enter false values to win. We may remove challenges, or limit the challenge features of accounts, that are used to cheat, harass or mislead others.', 'Challenge names and anything else others can see must not be offensive, hateful, sexually explicit, or infringe anyone’s rights.'],
      },
      {
        heading: 'Acceptable use',
        paragraphs: ['You agree not to:'],
        bullets: [
          'break the law, or use the app to defraud or harm anyone;',
          'access another person’s account or data, or try to;',
          'disrupt, overload, probe or reverse engineer the service or its security;',
          'use automated tools to create accounts, guess invite codes or collect data.',
        ],
      },
      {
        heading: 'Our part',
        paragraphs: ['We work to keep Wealth Journal available, accurate and secure, but we provide it “as is” and cannot promise that it will always be available or free of errors. We may change, add or remove features, and will tell you in the app before changes that affect you significantly.'],
      },
      {
        heading: 'Limitation of liability',
        paragraphs: ['As far as the law allows, we are not liable for losses arising from decisions made using the app, from inaccurate figures, or from the service being unavailable. Nothing in these terms limits rights you have that cannot be limited by law.'],
      },
      {
        heading: 'Ending your account',
        paragraphs: ['You can delete your account at any time from Me → Your data. We may suspend or close accounts that seriously or repeatedly break these terms, and will tell you why unless the law prevents us.'],
      },
      {
        heading: 'Governing law',
        paragraphs: ['These terms are governed by the laws of the Federal Republic of Nigeria, and disputes will be handled by Nigerian courts, unless the law of your own country gives you the right to use its courts.'],
      },
      {
        heading: 'Contact',
        paragraphs: [`For questions about these terms, ${contact()}.`],
      },
    ],
  };
}

function deleteAccount(): LegalDocument {
  return {
    slug: 'delete-account',
    title: 'Delete your Wealth Journal account',
    updatedOn,
    summary: 'You can delete your account and every record in it at any time.',
    sections: [
      {
        heading: 'In the app',
        paragraphs: ['Open Wealth Journal and go to Me → Your data → Delete account. Enter your password to confirm. Your account is deleted straight away.', 'If you want a copy first, use Export your data on the same page.'],
      },
      {
        heading: 'Without the app',
        paragraphs: [`If you no longer have the app, ${contact()} from the email address on your account and ask us to delete it. We will confirm it is you before deleting anything.`],
      },
      {
        heading: 'What is deleted',
        paragraphs: ['Your profile, picture, assets, valuations, liabilities, payments, goals, activity, settings, notification addresses and your part in every challenge. Other people in your challenges will no longer see you in them. Copies may remain in our backups for a short time until those backups are replaced. Nothing is kept for any other purpose.'],
      },
    ],
  };
}

export function getLegalDocument(slug: LegalSlug): LegalDocument {
  return { privacy, terms, 'delete-account': deleteAccount }[slug]();
}
