import { ADMIN_CLIENT } from "../../Infraestructure/AxiosConfig";
import {
  forgetSessionInfo,
  getSessionInfo,
  requestLogout,
  SESSION_RETRY_DELAY_MS,
} from "./authService";

// The library ships ES modules that Jest does not transform: a minimal model
jest.mock("@variamosple/variamos-components", () => {
  class ResponseModel {
    transactionId?: string;
    errorCode?: number;
    message?: string;
    data?: any;
    constructor(transactionId?: string) {
      this.transactionId = transactionId;
    }
    withError(errorCode: number, message: string) {
      this.errorCode = errorCode;
      this.message = message;
      return this;
    }
  }
  return { ResponseModel };
});

jest.mock("../../Infraestructure/AxiosConfig", () => ({
  ADMIN_CLIENT: { get: jest.fn(), post: jest.fn() },
}));

const get = ADMIN_CLIENT.get as jest.Mock;
const post = ADMIN_CLIENT.post as jest.Mock;

const user = { id: "user-a", name: "A", roles: [] };
const valid = {
  transactionId: "session-info",
  data: { user, authToken: "token-a", redirect: "/somewhere" },
};
const ok = (data: any) => Promise.resolve({ data });
const httpError = (status: number, data: any) =>
  Promise.reject({
    isAxiosError: true,
    message: `Request failed with status code ${status}`,
    response: { status, data },
  });
const networkError = () =>
  Promise.reject({ isAxiosError: true, message: "Network Error" });
const ended = { transactionId: "session-info", errorCode: 401, message: "ended" };

describe("getSessionInfo", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    get.mockReset();
    post.mockReset();
    forgetSessionInfo();
    jest.spyOn(console, "error").mockImplementation(() => {});
    jest.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  const run = async () => {
    const answer = getSessionInfo();
    // Let the first call fail, then pass the retry delay
    for (let i = 0; i < 5; i++) await Promise.resolve();
    jest.advanceTimersByTime(SESSION_RETRY_DELAY_MS);
    return answer;
  };

  it("returns a valid answer as it is", async () => {
    get.mockImplementationOnce(() => ok(valid));
    await expect(getSessionInfo()).resolves.toEqual(valid);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it.each([401, 403])("ends the session on a %i, without retry", async (status) => {
    get.mockImplementationOnce(() => ok(valid));
    await getSessionInfo();
    get.mockImplementationOnce(() => httpError(status, ended));
    await expect(getSessionInfo()).resolves.toEqual(ended);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("keeps the last valid session when the admin does not answer twice", async () => {
    get.mockImplementationOnce(() => ok(valid));
    await getSessionInfo();
    get.mockImplementation(() => networkError());

    const answer = await run();

    expect(get).toHaveBeenCalledTimes(3);
    expect(answer.errorCode).toBeUndefined();
    expect(answer.data?.user).toEqual(user);
    expect(answer.data?.authToken).toBe("token-a");
    // The redirect of the first answer is not followed again
    expect(answer.data?.redirect).toBeUndefined();
  });

  it("keeps the last valid session on an HTML error page of the gateway", async () => {
    get.mockImplementationOnce(() => ok(valid));
    await getSessionInfo();
    get.mockImplementation(() => httpError(502, "<html>502 Bad Gateway</html>"));

    const answer = await run();

    expect(answer.data?.user).toEqual(user);
  });

  it("keeps the last valid session on a 200 that is not JSON", async () => {
    get.mockImplementationOnce(() => ok(valid));
    await getSessionInfo();
    get.mockImplementation(() => ok("<!doctype html><html></html>"));

    const answer = await run();

    expect(answer.data?.user).toEqual(user);
  });

  it("returns the answer of the retry when it succeeds", async () => {
    const renewed = { ...valid, data: { ...valid.data, authToken: "token-b" } };
    get
      .mockImplementationOnce(() => networkError())
      .mockImplementationOnce(() => ok(renewed));

    await expect(run()).resolves.toEqual(renewed);
  });

  it("ends the session when the retry answers 401", async () => {
    get.mockImplementationOnce(() => ok(valid));
    await getSessionInfo();
    get
      .mockImplementationOnce(() => networkError())
      .mockImplementationOnce(() => httpError(401, ended));

    await expect(run()).resolves.toEqual(ended);

    // Forgotten: a later failure no longer brings the session back
    get.mockImplementation(() => networkError());
    const after = await run();
    expect(after.errorCode).toBeDefined();
  });

  it("returns an error when no session was ever valid", async () => {
    get.mockImplementation(() => networkError());

    const answer = await run();

    expect(answer.errorCode).toBeDefined();
    expect(answer.data).toBeUndefined();
  });

  it("forgets the session on logout and removes the copy of the tab", async () => {
    get.mockImplementationOnce(() => ok(valid));
    await getSessionInfo();
    sessionStorage.setItem("Project", "{}");
    sessionStorage.setItem("ProjectAuthor", "user-a");
    post.mockImplementationOnce(() => networkError());

    await requestLogout();

    expect(sessionStorage.getItem("Project")).toBeNull();
    expect(sessionStorage.getItem("ProjectAuthor")).toBeNull();
    get.mockImplementation(() => networkError());
    const after = await run();
    expect(after.errorCode).toBeDefined();
  });
});
