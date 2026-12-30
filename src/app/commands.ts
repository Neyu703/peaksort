import type { Controller } from './controller'
import type { Services } from './store'

type Command = (dispatch: unknown, getState: unknown, services: Services) => void

function command(run: (controller: Controller) => void): Command {
  return (_dispatch, _getState, services) => {
    if (services.controller) run(services.controller)
  }
}

export const commands = {
  start: () => command((c) => c.start()),
  stop: () => command((c) => c.stop()),
  retry: (side: Parameters<Controller['retry']>[0]) => command((c) => c.retry(side)),
  play: () => command((c) => c.play()),
  pause: () => command((c) => c.pause()),
  step: () => command((c) => c.step()),
  restart: () => command((c) => c.restart()),
  tick: (milliseconds: number) => command((c) => c.tick(milliseconds)),
}
