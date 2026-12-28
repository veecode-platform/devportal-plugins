import { fireEvent, render, screen } from '@testing-library/react';

import {
  ExtensionsConfigurationAlert,
  InstallationErrorAlert,
  ProductionEnvironmentAlert,
} from './SharedAlerts';

describe('alerts that point to the documentation', () => {
  it.each([
    ['production', ProductionEnvironmentAlert],
    ['installation disabled', ExtensionsConfigurationAlert],
  ])('send the %s reader to the VeeCode documentation', (_name, AlertView) => {
    render(<AlertView />);
    // The disabled-installation panel starts collapsed.
    screen.queryAllByRole('button').forEach(button => fireEvent.click(button));
    expect(
      screen.getByText(/view documentation/i).closest('a'),
    ).toHaveAttribute(
      'href',
      'https://docs.platform.vee.codes/devportal/plugins/adding/#via-marketplace',
    );
  });
});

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
