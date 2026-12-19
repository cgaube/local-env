import { readAgentFrames } from '#services/dashboard/agent-protocol.js'

describe('readAgentFrames', () => {
  test('reads the events and keeps a frame that is not complete', () => {
    expect(
      readAgentFrames(
        ': open\n\ndata: {"topic":"tools"}\n\ndata: {"topic":"ru',
      ),
    ).toEqual({ events: [{ topic: 'tools' }], rest: 'data: {"topic":"ru' })
  })

  test('skips comments and data that is not JSON', () => {
    expect(readAgentFrames(': open\n\ndata: nope\n\n')).toEqual({
      events: [],
      rest: '',
    })
  })
})
