import { initializeApp } from "firebase/app";
import {
  browserLocalPersistence,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  type User,
} from "firebase/auth";
import { doc, getDocFromServer, getFirestore } from "firebase/firestore";
import firebaseConfig from "../../firebase-applet-config.json";

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIREBASE_AUTH_DOMAINS_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`;

setPersistence(auth, browserLocalPersistence).catch(() => {
  // Ignore persistence errors in restricted private browsing modes
});

export interface GoogleSignInFailure {
  code: string;
  message: string;
  isUnauthorizedDomain: boolean;
  currentHostname: string;
}

export async function signInWithGoogleResilient(): Promise<
  { ok: true; user: User | null; redirected?: boolean } | { ok: false; failure: GoogleSignInFailure }
> {
  const currentHostname =
    typeof window !== "undefined" ? window.location.hostname : "";

  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return { ok: true, user: cred.user };
  } catch (err: unknown) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code || "")
        : "";

    if (
      code === "auth/popup-blocked" ||
      code === "auth/operation-not-supported-in-this-environment"
    ) {
      try {
        await signInWithRedirect(auth, googleProvider);
        return { ok: true, user: null, redirected: true };
      } catch (redirErr: unknown) {
        const redirCode =
          typeof redirErr === "object" && redirErr !== null && "code" in redirErr
            ? String((redirErr as { code?: unknown }).code || "")
            : code;
        return {
          ok: false,
          failure: {
            code: redirCode,
            message:
              redirErr instanceof Error
                ? redirErr.message
                : "Google Sign-In redirect failed.",
            isUnauthorizedDomain: redirCode === "auth/unauthorized-domain",
            currentHostname,
          },
        };
      }
    }

    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
      return {
        ok: false,
        failure: {
          code,
          message: "Google Sign-In popup was closed before completing sign-in.",
          isUnauthorizedDomain: false,
          currentHostname,
        },
      };
    }

    const isUnauthorizedDomain = code === "auth/unauthorized-domain";
    const friendlyMessage = isUnauthorizedDomain
      ? `The domain "${currentHostname}" is not yet authorized in Firebase Authentication. Add "${currentHostname}" under Firebase Console → Authentication → Settings → Authorized domains to enable Google Login & Cloud Save here.`
      : err instanceof Error
        ? err.message
        : "Google Sign-In failed.";

    return {
      ok: false,
      failure: {
        code,
        message: friendlyMessage,
        isUnauthorizedDomain,
        currentHostname,
      },
    };
  }
}

export async function consumePendingRedirectSignIn(): Promise<GoogleSignInFailure | null> {
  try {
    await getRedirectResult(auth);
    return null;
  } catch (err: unknown) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code || "")
        : "";
    const currentHostname =
      typeof window !== "undefined" ? window.location.hostname : "";
    return {
      code,
      message:
        code === "auth/unauthorized-domain"
          ? `The domain "${currentHostname}" is not authorized in Firebase Authentication.`
          : err instanceof Error
            ? err.message
            : "Sign-in redirect failed.",
      isUnauthorizedDomain: code === "auth/unauthorized-domain",
      currentHostname,
    };
  }
}

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Please check your Firebase configuration.");
    }
  }
}

testConnection();
