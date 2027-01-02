import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { productName } from "../shell/use-page.js";
import { Captcha } from "./captcha.js";
import { FormError, FormPage, HeroPage, StepTitle } from "./entry-page.js";
import { wideSoftButton } from "../ui/buttons.js";
import { primaryButton, quietButton } from "./field.js";
import { fieldOf, fieldsOf, showsCodeHint, type FormStep } from "./flow.js";
import { GoogleButton, GoogleFault } from "./google-button.js";
import { isGoogleOn } from "./google.js";
import { StepFields } from "./step-fields.js";
import { useAuthFlow } from "./use-auth-flow.js";

type Flow = ReturnType<typeof useAuthFlow>;

/** The page that a visitor signs in from, and comes back to. */
interface Origin {
  page: "list" | "invite";
  leave: () => void;
}

export function AuthScreen({
  onSignedIn,
  from,
}: {
  onSignedIn: () => void;
  /** Absent where this screen is the first one. */
  from?: Origin;
}) {
  const flow = useAuthFlow(onSignedIn, from ? "signIn" : "welcome");
  const { step, before } = flow;
  if (step === "welcome") return <Welcome flow={flow} />;

  const leave = before === "welcome" ? from?.leave : undefined;
  return (
    <FormPage step={step} onBack={leave ?? (() => flow.go(before))}>
      <StepForm flow={flow} step={step} from={from?.page} />
    </FormPage>
  );
}

function Welcome({ flow }: { flow: Flow }) {
  const { t } = useTranslation();

  return (
    <HeroPage>
      <p className="text-lead font-extrabold tracking-tight">{productName}</p>
      <StepTitle title={t("auth.welcome.title")} text={t("auth.welcome.text")} />
      <GoogleFault />
      <GoogleButton className={primaryButton} />
      <button
        type="button"
        className={isGoogleOn() ? wideSoftButton : primaryButton}
        onClick={() => flow.go("signIn")}
      >
        {t("auth.withEmail")}
      </button>
      <button type="button" className={quietButton} onClick={() => flow.go("register")}>
        {t("auth.createAccount")}
      </button>
    </HeroPage>
  );
}

/** What stands under the title of a step. */
function useStepText(step: FormStep, email: string, from: Origin["page"] | undefined) {
  const { t } = useTranslation();
  if (step === "register") return undefined;
  if (step === "confirm") return t("auth.codeSent", { email });
  if (step !== "signIn") return t(`auth.${step}.text`);
  if (from) return t(`auth.signIn.${from}`);
  return t(isGoogleOn() ? "auth.signIn.text" : "auth.signIn.emailOnly");
}

const codeInput = 'input[autocomplete="one-time-code"]';

function StepForm({
  flow,
  step,
  from,
}: {
  flow: Flow;
  step: FormStep;
  from: Origin["page"] | undefined;
}) {
  const { t } = useTranslation();
  const form = useRef<HTMLFormElement>(null);
  const focusOn = (field: string) => form.current?.querySelector<HTMLElement>(field)?.focus();
  const { error, values } = flow;
  const text = useStepText(step, values.email, from);
  const fields = fieldsOf(step, flow.askPassword);
  const refused = fields.find((name) => name === fieldOf(error));

  useEffect(() => {
    if (refused) focusOn('[aria-invalid="true"]');
  }, [refused]);

  const sendNewCode = async () => {
    if (await flow.sendNewCode()) focusOn(codeInput);
  };
  return (
    <>
      <StepTitle title={t(`auth.${step}.title`)} text={text} />
      <form
        ref={form}
        className="mt-5 mb-3 space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void flow.submit();
        }}
      >
        <StepFields
          step={step}
          fields={fields}
          values={values}
          onChange={flow.change}
          error={refused && error}
        />
        {step === "signIn" && (
          <button
            type="button"
            className="-mt-2 ml-auto block min-h-11 px-1.5 text-small font-extrabold underline underline-offset-3"
            onClick={() => flow.go("forgot")}
          >
            {t("auth.forgotPassword")}
          </button>
        )}
        <Captcha key={flow.attempt} onToken={flow.onCaptcha} />
        {error && !refused && <FormError>{t(error)}</FormError>}
        {refused !== "code" && (
          <button type="submit" className={primaryButton} disabled={!flow.canSubmit}>
            {t(`auth.${step}.submit`)}
          </button>
        )}
      </form>
      {showsCodeHint(step) ? (
        <button
          type="button"
          // the code that was typed is over, so this is what is left to do
          className={refused === "code" ? primaryButton : quietButton}
          disabled={!flow.canResend}
          onClick={() => void sendNewCode()}
        >
          {t(refused === "code" ? "auth.resend" : "auth.sendAgain")}
        </button>
      ) : (
        <OtherWays flow={flow} step={step} isFromList={from === "list"} />
      )}
    </>
  );
}

/** What can be done in place of a form without a code. */
function OtherWays({
  flow,
  step,
  isFromList,
}: {
  flow: Flow;
  step: FormStep;
  /** Whoever began on a list comes back from Google to this form, and not to a button there. */
  isFromList: boolean;
}) {
  const { t } = useTranslation();
  if (step === "forgot") return null;

  return (
    <div className="space-y-3">
      {isFromList && <GoogleFault />}
      <GoogleButton className={wideSoftButton} />
      {step === "signIn" && (
        <button type="button" className={quietButton} onClick={() => flow.go("register")}>
          {t("auth.createAccount")}
        </button>
      )}
    </div>
  );
}
