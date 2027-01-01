import type { Controller } from './controller'
import type { Services } from './store'

type Command = (dispatch: unknown, getState: unknown, services: Services) => void

function command(run: (controller: Controller) => void, sounding = false): Command {
  return (_dispatch, _getState, services) => {
    // Browsers only let sound start from a tap or key press: this is the one.
    if (sounding) services.synth?.unlock()
    if (services.controller) run(services.controller)
  }
}

export const commands = {
  start: () => command((c) => c.start(), true),
  stop: () => command((c) => c.stop()),
  watch: () => command((c) => c.watch(), true),
  tour: () => command((c) => c.tour(), true),
  skip: () => command((c) => c.skip()),
  endTour: () => command((c) => c.endTour()),
  retry: (side: Parameters<Controller['retry']>[0]) => command((c) => c.retry(side)),
  play: () => command((c) => c.play(), true),
  pause: () => command((c) => c.pause()),
  step: () => command((c) => c.step(), true),
  restart: () => command((c) => c.restart()),
  seek: (position: number) => command((c) => c.seek(position)),
  tick: (milliseconds: number) => command((c) => c.tick(milliseconds)),
  resume: () => command((c) => c.resume()),
  unlock: () => command(() => undefined, true),
}
