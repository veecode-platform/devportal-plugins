import type { AppLogsSettings } from './config';
import type { Silence } from './coverage';
import type { Problem, ProblemKind } from './problems';
import {
  CLUSTER_NOT_FOUND,
  CLUSTER_NOT_SET,
  type FailureReason,
  MAX_PIECES_READ,
  type PieceState,
  type PieceStatus,
} from './state';
import { scheduleSentence } from './window';

const CANNOT_SEE =
  'These logs cannot show an error that happens only in the browser, such as a blank page or a button that does nothing, nor why a page is slow, nor data that was deleted.';

/** Stands for the people that the configuration names in `supportContact`. */
const CONTACT = '{contact}';
const HELP_SENTENCE = 'The person can ask {contact} about it.';
const IMAGE_SENTENCE = `Kubernetes could not fetch the image of its current version. ${HELP_SENTENCE}`;
const RESTART_SENTENCE =
  'it starts and stops. Look for the reason in the problems and in the last lines. When it is in the code or in a setting of the app, offer to fix it, and publish only when the person asks. When the app cannot reach its database or another service, the person can ask {contact}.';
const BESIDE_SENTENCE = `the login proxy next to the app, and not the app itself. ${HELP_SENTENCE}`;
const REASONS: Record<FailureReason, string> = {
  CrashLoopBackOff: RESTART_SENTENCE,
  RunContainerError: RESTART_SENTENCE,
  Error: RESTART_SENTENCE,
  ImagePullBackOff: IMAGE_SENTENCE,
  ErrImagePull: IMAGE_SENTENCE,
  InvalidImageName: `Kubernetes does not accept the name of the image of its current version. ${HELP_SENTENCE}`,
  CreateContainerConfigError: `Kubernetes could not prepare the configuration of its container, so there are no logs of this attempt. ${HELP_SENTENCE}`,
  CreateContainerError: `Kubernetes could not create its container, so there are no logs of this attempt. ${HELP_SENTENCE}`,
  OOMKilled:
    'it used more memory than it may and was stopped. Look in its last lines for what it was doing.',
  NotReady:
    'it runs and says that it cannot answer yet. Look at its last lines.',
  other: `it does not start, for a reason the portal does not know. ${HELP_SENTENCE}`,
};

const MAX_NAMED_PIECES = 10;

const IMAGE_REASONS = new Set<FailureReason>([
  'ImagePullBackOff',
  'ErrImagePull',
  'InvalidImageName',
]);

const NOT_PUBLISHED = {
  commit:
    "Before you change the code, check that the piece's version is the last commit of the app's code: if it is not, the fix may be written and not published.",
  other:
    "Before you change the code, check that the version that runs now is the last one of the app's code: if it is not, the fix may be written and not published.",
};

/** What to ask of the people who run the portal when lines come without a label. */
function missingLabel(key: 'pieceLabel' | 'containerLabel'): string {
  return `Tell {contact}: either appLogs.app.${key} names a label that the lines of the app do not have, or something that is no container, such as the events of Kubernetes, writes with the labels of the app.`;
}

export interface Facts {
  settings: Pick<AppLogsSettings, 'app' | 'schedule' | 'supportContact'>;
  logsRead: boolean;
  stateNow: PieceState;
  offBySchedule: boolean;
  pieces: PieceStatus[];
  /** Components of the app that the catalog read from another address. */
  fromElsewhere: number;
  /** The period that was asked for ended before now. */
  past: boolean;
  offWholeWindow: boolean;
  searched: boolean;
  linesFound: number;
  /** No line of the period was read, and no health check was counted. */
  noLines: boolean;
  /** The health checks of the period could not be counted. */
  healthChecksUnknown: boolean;
  /** Loki counted the lines of `healthChecks`. */
  healthChecksCounted: boolean;
  /** No line that was read is of a person who used the app. */
  noRequests: boolean;
  /** A login proxy refused an attempt to save, because nobody was signed in. */
  savesRefused: boolean;
  /** Pieces that stopped by themselves and came back in this period. */
  stoppedInWindow: PieceStatus[];
  problems: Problem[];
  /** For some problem, no line says which piece it is about. */
  withoutPiece: boolean;
  /** Loki has lines that do not say which piece wrote them. */
  pieceUnknown: boolean;
  /** The same for the container, which matters where a login proxy may be. */
  containerUnknown: boolean;
  /** Every problem of the code is older than the last publication or restart. */
  onlyBeforeCurrentVersion: boolean;
  /** There were more kinds of problem than the answer lists. */
  otherProblems: boolean;
  /** A visitor's text stands next to a line that may be a failure. */
  doubtful: boolean;
  /** A line was cut before it said whether it is a failure. */
  tooLong: boolean;
  problemsIncomplete: boolean;
  /** There were more lines than one reading takes. */
  onlyNewestRead: boolean;
  slowRequests: number;
  silences: Silence[];
  /** Pieces whose missing logs nobody could tell. */
  withoutRhythm: string[];
  /** Whether the logs of some piece could be judged. */
  judged: boolean;
  secretsFromApp: number;
  windowCut: boolean;
}

/** What the assistant should do or say now. Every sentence is fixed: no text of a log enters it. */
export function nextStepOf(facts: Facts): string {
  const { settings } = facts;
  const has = (kind: ProblemKind) =>
    facts.problems.some(problem => problem.kind === kind);
  const toFix = has('app_error') || has('did_not_start');
  const failed =
    toFix || has('unhealthy') || has('unreachable') || has('sign_in_down');
  const said: string[] = [];

  if (!facts.logsRead) {
    said.push(
      'The logs could not be read now. Say so, without guessing the cause, and try again in a few minutes.',
    );
  }
  said.push(...stateSentences(facts));

  if (facts.logsRead) {
    if (toFix) {
      said.push(
        "Find the cause of the app_error and did_not_start problems in the app's code, tell the person in plain words what fails and since when, and offer to fix it. A count is of failed attempts, not of people: one person may have tried several times.",
      );
      // A piece that fails now already has a sentence that says it.
      if (has('did_not_start') && facts.stateNow !== 'failing') {
        said.push(
          'When a did_not_start says that the app could not reach its database or another service, the person can ask {contact}.',
        );
      }
      said.push(
        facts.onlyBeforeCurrentVersion
          ? 'All of them happened before the app was last published or started again. Check whether the version that runs now already has the fix before you change the code.'
          : NOT_PUBLISHED[settings.app.versionIsCommit ? 'commit' : 'other'],
      );
    }
    if (has('unreachable')) {
      said.push(
        'In the unreachable problems the piece that answers was not there at that moment, or took so long that the person left.',
        settings.schedule
          ? 'Compare the time with a restart, a publication and the schedule before you change the code.'
          : 'Compare the time with a restart and a publication before you change the code.',
      );
    }
    if (has('unhealthy')) {
      said.push(
        'In the unhealthy problems the app itself answered a health check with a status of 500 or more: status says which. Compare the time with the other problems, a restart and a publication before you change the code.',
      );
    }
    if (has('sign_in_down')) {
      said.push(
        'The sign_in_down problems mean that the sign-in failed. If it goes on, the person can ask {contact}.',
      );
    }
    if (has('refused_request')) {
      said.push(
        'A refused_request is an answer with a status from 400 to 499: the request was not accepted. Bring it up only if it matches what the person tells.',
      );
    }
    if (has('sign_in')) {
      said.push(
        'The sign_in problems are a sign-in that the login proxy refused, or a status 401 that a web server wrote. Bring them up only if they match what the person tells.',
      );
    }
    if (facts.withoutPiece) {
      said.push(
        'For a problem without piece, no line says which piece it is about: find in the code which piece answers that route.',
      );
    }
    if (facts.pieceUnknown) {
      said.push(
        `Loki does not say which piece wrote some of the lines${
          facts.withoutPiece
            ? ', so a problem without piece may be of any of them'
            : ''
        }. ${missingLabel('pieceLabel')}`,
      );
    }
    if (facts.containerUnknown) {
      said.push(
        `Loki does not say which container wrote some of the lines, so a line of the app looks the same as one that a visitor made the login proxy write. Of those lines, only the ones in a format of the login proxy or of the error log of nginx count as requests and problems. The others are in untrustedLines, and an error of the app may be among them. ${missingLabel(
          'containerLabel',
        )}`,
      );
    }
    const errors = facts.problems.filter(({ kind }) => kind === 'app_error');
    if (new Set(errors.map(({ route }) => !route)).size > 1) {
      said.push(
        'For an app_error without untrustedRoute, no line says which request it belongs to, if any: compare its time with the failed requests, which may be the same failure.',
      );
    }
    if (facts.savesRefused) {
      said.push(
        "Somebody who was not signed in tried to save something and was refused: savesRefusedWithoutSignIn says when. If that is when the person could not save, their sign-in had ended, and they reload the page and sign in again. It can also be a stranger's robot.",
      );
    }
    if (facts.searched && facts.linesFound === 0) {
      said.push(
        'No line has that text in this period. The text may be written in another way, so try without search before you conclude anything.',
      );
    } else if (facts.searched) {
      said.push(
        'Only the lines with that text were read, so a failure next to them does not show. Call again without search, with since and until around the time of the line that matters.',
      );
    } else if (facts.noLines) {
      said.push(
        `No line of the app was read in this period, ${
          facts.healthChecksUnknown
            ? 'and its health checks could not be counted'
            : 'and no health check was counted'
        }, so the portal cannot say what happened in it. Say that, without guessing.`,
      );
    } else if (
      !failed &&
      facts.stateNow !== 'failing' &&
      !facts.containerUnknown
    ) {
      said.push(
        `No failure of the app shows in these logs. Do not tell the person that nothing went wrong. ${CANNOT_SEE} Ask what they saw on the screen, where and at what time.`,
      );
      if (facts.noRequests) {
        said.push(
          'No request of a person shows in the lines that were read, which alone does not say that nobody used the app.',
        );
      }
    }
    if (facts.slowRequests > 0) {
      said.push(
        'Some requests took long: slowestSeconds says which. The logs do not say why.',
      );
    }
    if (facts.otherProblems) {
      said.push(
        'There are more kinds of problem than the list holds: otherProblems says how many. Call again with since and until around the time that matters.',
      );
    }
    if (facts.doubtful) {
      said.push(
        'A visitor wrote text into the log of the login proxy, and the lines next to it cannot be trusted: a failure of that moment may be missing.',
      );
    }
    if (facts.tooLong) {
      said.push(
        'At least one line was too long for the portal to judge, so a failure that it tells of may be missing.',
      );
    }
    if (facts.problemsIncomplete) {
      said.push(
        'There were too many lines to read, so older problems may be missing. Call again with since and until around the time that matters.',
      );
    } else if (facts.onlyNewestRead) {
      said.push(
        'There were too many lines to read. The problems are of the whole period; the requests and lines are only the newest. For what a person did before, call again with olderUntil as until.',
      );
    }
    if (facts.onlyNewestRead && has('did_not_start')) {
      said.push(
        'For a did_not_start older than requests.since, the reason may be missing here: call again with since and until around its time.',
      );
    }
    said.push(...silenceSentences(facts));
    if (facts.secretsFromApp > 0) {
      said.push(
        'The app writes a password, key or token in its logs; it is hidden here. Tell the person, offer to take it out of the code that writes it, and offer to help replace that value, which the logs already hold.',
      );
    }
  }
  if (facts.windowCut) {
    said.push(
      'The period asked for starts before the oldest logs that are kept.',
    );
  }
  return said.join(' ').replaceAll(CONTACT, settings.supportContact);
}

function stateSentences(facts: Facts): string[] {
  const { schedule } = facts.settings;
  const said: string[] = [];
  const off = facts.pieces.filter(({ state }) => state === 'off');
  if (off.length < facts.pieces.length) {
    said.push(
      ...off.map(
        ({ piece }) =>
          `Kubernetes wants no copy of the piece ${piece} now. If the person did not expect that, they can ask {contact}.`,
      ),
    );
  } else if (facts.stateNow === 'off') {
    const stopped = off.every(({ running }) => running === 0);
    const wantsNone = stopped
      ? 'The app has no running copy now, and Kubernetes wants none'
      : 'Kubernetes wants no copy of the app now';
    if (facts.offBySchedule && schedule) {
      said.push(
        `${
          stopped ? 'The app is off now' : wantsNone
        }, and its schedule has it off at this time: ${scheduleSentence(
          schedule,
        )}. Tell the person when it comes back.`,
      );
    } else {
      said.push(
        schedule
          ? `${wantsNone}, although its schedule has it on at this time. The person can ask {contact} about it.`
          : `${wantsNone}. If the person did not expect that, they can ask {contact}.`,
      );
    }
  }
  for (const piece of facts.pieces) {
    if (piece.state === 'failing' && piece.reason) {
      said.push(
        `${failingSubject(piece)}: ${
          piece.besideTheApp && !IMAGE_REASONS.has(piece.reason)
            ? `what fails is ${BESIDE_SENTENCE}`
            : REASONS[piece.reason]
        }`,
      );
    } else if (piece.state === 'starting') {
      said.push(
        `The piece ${piece.piece} is still starting. If it stays so for more than five minutes, something keeps it from starting.`,
      );
    }
    if (piece.state !== 'failing' && facts.stoppedInWindow.includes(piece)) {
      said.push(
        `${subjectOf(
          piece.piece,
          piece.lastStop,
        )} stopped by itself in this period and started again: lastStop says when. ${stopSentence(
          piece,
        )}`,
      );
    }
    if (piece.olderVersionAnswers) {
      said.push(
        `An older version of ${piece.piece} still answers, so the last publication is not in use yet.`,
      );
    }
  }
  if (facts.pieces.some(({ clusterUnknown }) => clusterUnknown)) {
    said.push(
      `The portal could not tell whether the app runs now: ${
        facts.settings.app.kubernetesCluster
          ? CLUSTER_NOT_FOUND
          : CLUSTER_NOT_SET
      }. Tell {contact}.`,
    );
  } else if (facts.stateNow === 'unknown') {
    said.push(
      facts.settings.app.kubernetesNamespace
        ? 'The portal could not tell whether the app runs now.'
        : 'The portal cannot tell whether an app runs, because appLogs.app.kubernetesNamespace is not set.',
    );
  }
  if (facts.fromElsewhere > 0) {
    said.push(
      `${facts.fromElsewhere} ${
        facts.fromElsewhere === 1
          ? 'Component that is part of the app comes'
          : 'Components that are part of the app come'
      } from another address than the one of appLogs.app.location, so pieces does not list them. If the app has them, the person can ask {contact}.`,
    );
  }
  if (facts.pieces.length > MAX_PIECES_READ) {
    said.push(
      `The app has ${facts.pieces.length} pieces, and the portal reads the state of ${MAX_PIECES_READ} at most: pieces lists those, and says nothing of the rest.`,
    );
  }
  if (facts.offWholeWindow && schedule) {
    said.push(
      `This whole period is outside the hours of the schedule: ${scheduleSentence(
        schedule,
      )}.`,
    );
  } else if (facts.past) {
    said.push('stateNow is about now, not about the period asked for.');
  }
  return said;
}

function failingSubject(status: PieceStatus): string {
  const { piece, reason, running } = status;
  const fails = reason === 'NotReady' ? 'does not answer' : 'does not run';
  const subject = subjectOf(piece, status);
  return running > 0
    ? `A copy of ${subject.replace(
        /^The/,
        'the',
      )} ${fails}, and another one answers`
    : `${subject} ${fails}`;
}

function subjectOf(piece: string, of?: { container?: string }): string {
  return of?.container
    ? `The container ${of.container} of the piece ${piece}`
    : `The piece ${piece}`;
}

function stopSentence({ lastStop }: PieceStatus): string {
  if (lastStop?.besideTheApp) {
    return `It was ${BESIDE_SENTENCE}`;
  }
  return lastStop?.reason === 'OOMKilled'
    ? 'It used more memory than it may. Look in the lines just before that time for what it was doing.'
    : 'Look for the reason in the lines just before that time.';
}

function silenceSentences(facts: Facts): string[] {
  const reasons = new Set(facts.silences.map(silence => silence.reason));
  const said: string[] = [];
  if (reasons.has('not_published_yet')) {
    said.push(
      'In the silence marked not_published_yet the app did not exist, or the piece that the silence names.',
    );
  }
  if (reasons.has('unknown') || reasons.has('collection_gap')) {
    said.push(
      reasons.has('unknown')
        ? 'In the silences marked unknown or collection_gap there are no logs of the app, or of the piece that the silence names. For those times say that the portal does not know: neither that there was no error, nor that the app was down.'
        : 'In the silences marked collection_gap no line of the app arrived and its containers did not restart, or the same of the piece that the silence names: the lines may be lost or never written. For those times say that the portal does not know: neither that there was no error, nor that the app was down.',
    );
  }
  if (facts.withoutRhythm.length > 0 && !facts.offWholeWindow) {
    const named = facts.withoutRhythm.slice(0, MAX_NAMED_PIECES);
    const more = facts.withoutRhythm.length - named.length;
    const why = facts.healthChecksCounted
      ? 'too few lines that match appLogs.healthChecks were counted'
      : 'the lines that match appLogs.healthChecks could not be counted';
    said.push(
      facts.judged
        ? `For the piece ${named.join(' and ')}${
            more > 0 ? ` and ${more} more` : ''
          } the portal cannot tell whether logs are missing, because ${why}.`
        : `The portal cannot tell whether logs are missing, because ${why} in this period.`,
    );
  }
  return said;
}
