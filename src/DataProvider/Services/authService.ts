import {
  ResponseModel,
  SessionInfoResponse,
} from "@variamosple/variamos-components";
import axios from "axios";
import { clearTabCopy, setTabCopyClosed } from "../../Application/Project/TabCopy";
import { ADMIN_CLIENT } from "../../Infraestructure/AxiosConfig";

// The session check runs every minute. Only a 401 or a 403 means that the
// session has ended: any other failure (network, time-out, admin restarting,
// HTML error page of the gateway) keeps the last valid answer, so the editor
// and the project in memory are not dropped.
export const SESSION_RETRY_DELAY_MS = 2000;

let lastValidSessionInfo: ResponseModel<SessionInfoResponse> | null = null;

export const forgetSessionInfo = (): void => {
  lastValidSessionInfo = null;
};

const isSessionEnd = (error: unknown): boolean => {
  const status = axios.isAxiosError(error) ? error.response?.status : undefined;
  return status === 401 || status === 403;
};

const requestSessionInfo = (): Promise<ResponseModel<SessionInfoResponse>> =>
  ADMIN_CLIENT.get("/auth/session-info", {
    headers: {
      "Cache-Control": "no-cache",
      Pragma: "no-cache",
    },
  }).then((response) => {
    // A page instead of JSON (gateway or fallback page) is not an answer
    if (!response.data || typeof response.data !== "object") {
      throw new Error("Unexpected answer to the session check.");
    }
    return response.data;
  });

const toErrorResponse = (
  error: unknown
): ResponseModel<SessionInfoResponse> => {
  if (axios.isAxiosError(error)) {
    console.error("Axios error:", error.message);

    const response = error.response?.data;

    if (!!response) {
      return response;
    }

    return new ResponseModel<SessionInfoResponse>("BACK-ERROR").withError(
      Number.parseInt(error.code || "500"),
      "Error when comunicating with the back-end."
    );
  }

  console.error("Unexpected error:", error);

  return new ResponseModel<SessionInfoResponse>("APP-ERROR").withError(
    500,
    "Error when trying to get session info, please try again later."
  );
};

const keep = (
  response: ResponseModel<SessionInfoResponse>
): ResponseModel<SessionInfoResponse> => {
  if (response && !response.errorCode && response.data?.user) {
    // Kept without its redirect, which must not be followed twice
    lastValidSessionInfo = Object.assign(
      new ResponseModel<SessionInfoResponse>(response.transactionId),
      response,
      { data: { ...response.data, redirect: undefined } }
    );
  }
  return response;
};

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export const getSessionInfo = (): Promise<
  ResponseModel<SessionInfoResponse>
> => {
  return requestSessionInfo()
    .then(keep)
    .catch((error) => {
      if (isSessionEnd(error)) {
        forgetSessionInfo();
        return toErrorResponse(error);
      }
      return wait(SESSION_RETRY_DELAY_MS)
        .then(requestSessionInfo)
        .then(keep)
        .catch((retryError) => {
          if (isSessionEnd(retryError)) {
            forgetSessionInfo();
          } else if (lastValidSessionInfo) {
            console.warn(
              "Session check failed, the last valid session is kept:",
              axios.isAxiosError(retryError) ? retryError.message : retryError
            );
            return lastValidSessionInfo;
          }
          return toErrorResponse(retryError);
        });
    });
};

export const requestLogout = (): Promise<ResponseModel<void>> => {
  // Nothing of this user stays in the tab, whatever the answer of the admin,
  // and the open editor must not write it back while the page leaves
  setTabCopyClosed(true);
  clearTabCopy();
  forgetSessionInfo();

  return ADMIN_CLIENT.post("/auth/logout")
    .then(() => {})
    .catch((error) => {
      // Refused for another reason than a session already over: the user stays
      // signed in and keeps working
      if (!isSessionEnd(error)) {
        setTabCopyClosed(false);
      }
      if (axios.isAxiosError(error)) {
        console.error("Axios error:", error.message);

        const response = error.response?.data;

        if (!!response) {
          return response;
        }

        return new ResponseModel("BACK-ERROR").withError(
          Number.parseInt(error.code || "500"),
          "Error when comunicating with the back-end."
        );
      } else {
        console.error("Unexpected error:", error);

        return new ResponseModel("APP-ERROR").withError(
          500,
          "Error when trying to logout, please try again later."
        );
      }
    });
};
