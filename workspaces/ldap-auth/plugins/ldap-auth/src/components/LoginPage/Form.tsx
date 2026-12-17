import { Content, Page } from '@backstage/core-components';
import { useEffect, useState } from 'react';
import Paper from '@mui/material/Paper';
import TextField from '@mui/material/TextField';
import Container from '@mui/material/Container';
import Button from '@mui/material/Button';
import Alert from '@mui/material/Alert';
import PasswordValidator from 'password-validator';

export type LoginFormProps = {
    onSubmit: (username: string, password: string) => void;
    onSignInError?: (error: Error) => void;
    error?: Error;
    initialUsername?: string;
    helperTextUsername?: string;
    helperTextPassword?: string;
    validateUsername?: (usr: string) => boolean;
    validatePassword?: (pass: string) => boolean;
    usernameLabel?: string;
};


const passwordSchema = new PasswordValidator();
const usernameSchema = new PasswordValidator();

passwordSchema.is().min(4).not().spaces();
usernameSchema.is().min(4).is().max(40).not().spaces();

// The backend answers 401 only when the credentials are missing; a refusal by
// the LDAP server and a server out of reach both arrive as another error.
const SIGN_IN_FAILED =
    'Sign-in failed. Check the user name and the password. If they are correct, the LDAP server may be unavailable: contact the administrator.';

export const LoginForm = ({
    onSubmit,
    onSignInError,
    error,
    initialUsername = '',
    helperTextUsername,
    helperTextPassword,
    validatePassword,
    validateUsername,
    usernameLabel,
}: LoginFormProps) => {
    const validatePasswd =
        validatePassword || passwordSchema.validate.bind(passwordSchema);
    const validateUsern =
        validateUsername || usernameSchema.validate.bind(usernameSchema);

    const [username, setUsername] = useState(initialUsername);
    const [password, setPassword] = useState('');
    const [uError, setUError] = useState(Boolean(error));
    const [pError, setPError] = useState(Boolean(error));

    function onClick() {
        const isUsernameValid = validateUsern(username) as boolean;
        const isPasswordValid = validatePasswd(password) as boolean;
        setUError(!isUsernameValid);
        setPError(!isPasswordValid);

        if (isUsernameValid && isPasswordValid) onSubmit(username, password);
    }

    useEffect(() => {
        if (error && onSignInError) {
            onSignInError(error);
        }
    }, [error, onSignInError]);

    useEffect(() => {
        const keyDownHandler = (event: {
            key: string;
            preventDefault: () => void;
        }) => {
            if (event.key === 'Enter') {
                event.preventDefault();
                onClick();
            }
        };

        document.addEventListener('keydown', keyDownHandler);

        return () => {
            document.removeEventListener('keydown', keyDownHandler);
        };
    });

    return (
        <Page themeId="tool">
            <Content>
                <Container maxWidth="sm">
                    <Paper
                        elevation={4}
                        sx={{
                            padding: 2,
                            textAlign: 'center',
                            color: 'text.secondary',
                        }}
                    >
                        <form onSubmit={(e) => e.preventDefault()}>
                            {error && (
                                <Alert
                                    severity="error"
                                    sx={{ mb: 1, textAlign: 'left' }}
                                >
                                    {SIGN_IN_FAILED}
                                </Alert>
                            )}
                            <TextField
                                required
                                label={usernameLabel || 'LDAP Name'}
                                onChange={(e) => setUsername(e.target.value)}
                                value={username}
                                type="username"
                                autoComplete="username"
                                id="username"
                                error={uError}
                                helperText={helperTextUsername}
                                fullWidth
                                size="small"
                                margin="dense"
                            />
                            <TextField
                                required
                                label="Password"
                                onChange={(e) => setPassword(e.target.value)}
                                value={password}
                                id="password"
                                type="password"
                                autoComplete="password"
                                error={pError}
                                helperText={helperTextPassword}
                                fullWidth
                                size="small"
                                margin="dense"
                            />
                            <Button
                                variant="contained"
                                color="primary"
                                size="large"
                                fullWidth
                                onClick={onClick}
                                type="submit"
                                style={{ marginTop: 16 }}
                            >
                                Login
                            </Button>
                        </form>
                    </Paper>
                </Container>
            </Content>
        </Page>
    );
};
