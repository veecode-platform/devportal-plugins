const POLICY_VERSION = '2012-10-17';
/** AWS appends six random characters to a secret's name in its ARN. */
const SECRET_ARN_SUFFIX = '-??????';
const WRITE_ACTIONS = [
  'secretsmanager:CreateSecret',
  'secretsmanager:PutSecretValue',
  'secretsmanager:TagResource',
  'secretsmanager:DescribeSecret',
];
const DESCRIBE_ACTIONS = ['secretsmanager:DescribeSecret'];
/** CreateSecret with tags also needs TagResource, per the CreateSecret API reference. */
const LOGIN_SECRET_ACTIONS = [
  'secretsmanager:CreateSecret',
  'secretsmanager:DescribeSecret',
  'secretsmanager:TagResource',
];
const LOGIN_CLIENT_ACTIONS = [
  'cognito-idp:ListUserPoolClients',
  'cognito-idp:DescribeUserPoolClient',
  'cognito-idp:CreateUserPoolClient',
];

interface Statement {
  Effect: 'Allow';
  Action: string[];
  Resource: string[];
}

/**
 * The session policy the writer role's AssumeRole carries. IAM grants a call
 * only where both the role and the session policy allow it, so the session
 * reaches the one secret this call names, whatever the role itself allows.
 */
export function writeSessionPolicy(options: {
  roleArn: string;
  region: string;
  path: string;
}): string {
  return policy([
    allow(WRITE_ACTIONS, [
      secretArn(options.roleArn, options.region, options.path),
    ]),
  ]);
}

export function loginSessionPolicy(options: {
  roleArn: string;
  secretsRegion: string;
  secretPaths: string[];
  userPoolRegion: string;
  userPoolId: string;
}): string {
  return policy([
    allow(LOGIN_CLIENT_ACTIONS, [
      `arn:${partitionOf(options.roleArn)}:cognito-idp:${
        options.userPoolRegion
      }:*:userpool/${options.userPoolId}`,
    ]),
    allow(
      LOGIN_SECRET_ACTIONS,
      options.secretPaths.map(path =>
        secretArn(options.roleArn, options.secretsRegion, path),
      ),
    ),
  ]);
}

/**
 * Describe-only, over the paths each name of the given globs can produce. The
 * list action passes one glob per configured environment.
 */
export function describeSessionPolicy(options: {
  roleArn: string;
  region: string;
  globs: string[];
}): string {
  return policy([
    allow(
      DESCRIBE_ACTIONS,
      options.globs.map(glob =>
        secretArn(options.roleArn, options.region, glob),
      ),
    ),
  ]);
}

/** The partition of the writer role, such as aws, aws-us-gov or aws-cn. */
function partitionOf(roleArn: string): string {
  return roleArn.split(':')[1];
}

function secretArn(roleArn: string, region: string, path: string): string {
  return `arn:${partitionOf(
    roleArn,
  )}:secretsmanager:${region}:*:secret:${path}${SECRET_ARN_SUFFIX}`;
}

function allow(actions: string[], resources: string[]): Statement {
  return { Effect: 'Allow', Action: actions, Resource: resources };
}

function policy(statements: Statement[]): string {
  return JSON.stringify({ Version: POLICY_VERSION, Statement: statements });
}
