import { render, screen } from '@testing-library/react';

import { InstallationErrorAlert } from './SharedAlerts';

describe('InstallationErrorAlert', () => {
  it('names the missing variables, the restart, the secrets and the source code link', () => {
    render(
      <InstallationErrorAlert
        message="Missing environment variables in the portal pod: GITLAB_HOST, GITLAB_DISCOVERY_GROUP. Create them ..."
        sourceCodeUrl="https://github.com/backstage/backstage/blob/master/plugins/catalog-backend-module-gitlab"
      />,
    );
    expect(
      screen.getByText('Missing environment variables in the portal pod'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/GITLAB_HOST, GITLAB_DISCOVERY_GROUP/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/only read after the portal restarts/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/stored in the database as plain text/),
    ).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute(
      'href',
      'https://github.com/backstage/backstage/blob/master/plugins/catalog-backend-module-gitlab',
    );
  });

  it('shows any other error as sent', () => {
    render(<InstallationErrorAlert message="Failed to save" />);
    expect(screen.getByText('Failed to save')).toBeInTheDocument();
    expect(screen.queryByTestId('missing-environment-variables')).toBeNull();
  });
});
