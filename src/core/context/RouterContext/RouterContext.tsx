import {
  Events,
  getBasePath,
  isAbsoluteUrl,
  RouterContext,
} from "@variamosple/variamos-components";
import { FC, ReactNode, useCallback, useEffect, useMemo } from "react";
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { hasOtherScheme } from "./otherScheme";

export const RouterProvider: FC<{ children?: ReactNode }> = ({ children }) => {
  const navigate = useNavigate();
  const params = useParams();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const pathname = useMemo(() => getBasePath(), []);

  const navigateTo = useCallback(
    (url: string, options: any) => {
      if (hasOtherScheme(url)) {
        console.warn("Navigation refused: not a web address");
        return;
      }
      const basePath = window.location.origin + pathname;
      const newUrl = url.replace(basePath, "");
      if (isAbsoluteUrl(url) && (!url.startsWith(basePath) || !newUrl.startsWith("#"))) {
        window.open(url, options?.target || "_self");
      } else {
        navigate(url.replace(basePath, "").replace(/^#/, ""), options);
      }
    },
    [navigate, pathname]
  );

  useEffect(() => {
    const eventListener = (event: CustomEvent<string>) => {
      navigateTo(event.detail, {});
    };

    Events.subscribe<string>("variamosNavigate", eventListener);

    return () => Events.unsubscribe("variamosNavigate", eventListener);
  }, [navigateTo]);

  return (
    <RouterContext.Provider
      value={{
        params,
        queryParams: searchParams,
        pathname: location.pathname,
        navigate: navigateTo,
        basePath: pathname,
      }}
    >
      {children}
    </RouterContext.Provider>
  );
};
