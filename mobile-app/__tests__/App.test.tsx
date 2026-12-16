/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';

jest.mock('react-native-safe-area-context', () => {
  const actual = jest.requireActual('react-native-safe-area-context');
  return {
    ...actual,
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  };
});

test('renders correctly without act warnings', async () => {
  const infoSpy = jest.spyOn(console, 'info').mockImplementation(() => {});
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;

  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<App />);
    await Promise.resolve();
  });

//checking assertion untuk console.info
  expect(infoSpy).toHaveBeenCalledWith(
    expect.stringMatching(
      /^\[EXP_MARKER\] FLOW_ACTIVE=flow_a SRC=remote_config_default TS=\d+$/,
    ),
  );

  await ReactTestRenderer.act(async () => {
    renderer?.unmount();
  });
  infoSpy.mockRestore();
});
