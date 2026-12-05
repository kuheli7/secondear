export function shouldPanic(answer, { thinking, requestId, shownFor }) {
  return answer?.verdict === "STOP"
    && requestId !== shownFor
    && (!thinking || answer.hard_flag === true);
}
