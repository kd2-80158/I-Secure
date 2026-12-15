// Adapted for React lifecycle, plain text and local topics.
// https://github.com/Peekobot/peekobot/blob/master/peekobot.js · blob 69efb4447ed085914425551c94b97230d085c880 · MIT, see LICENSE
export default function bot(chat, start) {
  const peekobot = document.getElementById("peekobot");
  const container = document.getElementById("peekobot-container");
  const inner = document.getElementById("peekobot-inner");

  const sleep = function (ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  };

  const scrollContainer = function () {
    inner.scrollTop = inner.scrollHeight;
  };

  const insertNewChatItem = function (elem) {
    peekobot.appendChild(elem);
    scrollContainer();
    elem.classList.add("activated");
  };

  const printResponse = async function (step) {
    const response = document.createElement("div");
    response.classList.add("chat-response");
    response.textContent = step.text;
    insertNewChatItem(response);

    await sleep(80);

    if (step.options) {
      const choices = document.createElement("div");
      choices.classList.add("choices");
      step.options.forEach(function (option) {
        const button = document.createElement(option.url ? "a" : "button");
        button.classList.add("choice");
        button.textContent = option.text;
        if (option.url) {
          button.href = option.url;
          button.target = "_blank";
          button.rel = "noreferrer";
        } else {
          button.dataset.next = option.next;
        }
        choices.appendChild(button);
      });
      insertNewChatItem(choices);
    } else if (step.next) {
      printResponse(chat[step.next]);
    }
  };

  const printChoice = function (choice) {
    const choiceElem = document.createElement("div");
    choiceElem.classList.add("chat-ask");
    choiceElem.textContent = choice.textContent;
    insertNewChatItem(choiceElem);
  };

  const disableAllChoices = function () {
    const choices = container.querySelectorAll(".choice");
    choices.forEach(function (choice) {
      choice.disabled = "disabled";
    });
    return;
  };

  const handleChoice = async function (e) {
    if (!e.target.matches("button.choice")) return;
    e.preventDefault();
    const choice = e.target;

    disableAllChoices();

    printChoice(choice);
    scrollContainer();

    await sleep(80);

    if (choice.dataset.next) {
      printResponse(chat[choice.dataset.next]);
    }
    // Need to disable buttons here to prevent multiple choices
  };

  const startConversation = function () {
    peekobot.replaceChildren();
    printResponse(chat[start]);
  };

  const init = function () {
    container.addEventListener("click", handleChoice);

    startConversation();
    return () => container.removeEventListener("click", handleChoice);
  };
  return init();
}
