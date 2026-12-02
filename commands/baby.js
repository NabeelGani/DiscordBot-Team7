import {
  InteractionResponseFlags,
  InteractionResponseType,
} from 'discord-interactions';

const SUGGESTION_COUNT = 5;

const NAME_POOLS = {
  boy: {
    A: 'Aaron, Adam, Adrian, Alexander, Andrew, Arthur',
    B: 'Benjamin, Bennett, Blake, Brandon, Brooks, Bryce',
    C: 'Caleb, Cameron, Carter, Charles, Christian, Christopher',
    D: 'Daniel, David, Dean, Declan, Dominic, Dylan',
    E: 'Easton, Edward, Eli, Elijah, Elliot, Ethan',
    F: 'Felix, Finn, Finley, Francis, Franklin, Frederick',
    G: 'Gabriel, Gavin, George, Grant, Grayson, Griffin',
    H: 'Harrison, Harvey, Henry, Holden, Hudson, Hugo',
    I: 'Ian, Ibrahim, Idris, Iker, Isaac, Isaiah',
    J: 'Jack, Jacob, James, Jasper, Julian, Judah',
    K: 'Kai, Kieran, Kingston, Knox, Kobe, Kyle',
    L: 'Leo, Levi, Liam, Lincoln, Logan, Lucas',
    M: 'Mason, Mateo, Matthew, Micah, Miles, Milo',
    N: 'Nathan, Nicholas, Noah, Nolan, Nico, Norman',
    O: 'Oliver, Omar, Orion, Oscar, Otto, Owen',
    P: 'Parker, Patrick, Paul, Peter, Phoenix, Preston',
    Q: 'Quentin, Quincy, Quinton, Qasim, Quade, Quinn',
    R: 'Rafael, Raymond, Reid, Remy, River, Rowan',
    S: 'Samuel, Santiago, Sebastian, Silas, Simon, Spencer',
    T: 'Theodore, Thomas, Timothy, Tobias, Tristan, Tyler',
    U: 'Ulysses, Umar, Uriah, Usman, Uriel, Urban',
    V: 'Valentin, Victor, Vincent, Viraj, Vladimir, Vance',
    W: 'Walter, Wesley, William, Wyatt, Warren, Winston',
    X: 'Xander, Xavier, Xavi, Xerxes, Xeno, Xabier',
    Y: 'Yusuf, Yahir, Yale, Yannick, Yosef, Yuri',
    Z: 'Zachary, Zain, Zander, Zion, Zeke, Zayn',
  },
  girl: {
    A: 'Amelia, Ava, Abigail, Alice, Audrey, Aurora',
    B: 'Bella, Beatrice, Brielle, Brooklyn, Blair, Brianna',
    C: 'Charlotte, Chloe, Claire, Clara, Cora, Camila',
    D: 'Daisy, Delilah, Diana, Daphne, Daniela, Danielle',
    E: 'Eleanor, Ella, Emilia, Evelyn, Eva, Elise',
    F: 'Faith, Fiona, Freya, Francesca, Felicity, Florence',
    G: 'Gabriella, Grace, Gemma, Georgia, Gianna, Giselle',
    H: 'Hannah, Harper, Hazel, Heidi, Hope, Harlow',
    I: 'Isabella, Isla, Ivy, Iris, Imogen, Irene',
    J: 'Julia, Josephine, Jade, Jasmine, Juliet, Juniper',
    K: 'Katherine, Kayla, Keira, Kylie, Kira, Kendall',
    L: 'Lily, Lucy, Leah, Layla, Lydia, Luna',
    M: 'Mia, Maya, Madeline, Mila, Morgan, Melody',
    N: 'Nora, Natalie, Naomi, Nina, Nicole, Nadia',
    O: 'Olivia, Ophelia, Octavia, Oakley, Odette, Olive',
    P: 'Penelope, Paige, Phoebe, Piper, Poppy, Priya',
    Q: 'Queenie, Quinn, Quiana, Quetzalli, Querida, Qadira',
    R: 'Rose, Ruby, Riley, Rebecca, Rosalie, Rachel',
    S: 'Sophia, Stella, Sarah, Sadie, Scarlett, Savannah',
    T: 'Taylor, Thea, Talia, Tessa, Trinity, Teresa',
    U: 'Uma, Unity, Ursula, Ulani, Ulyana, Usha',
    V: 'Violet, Victoria, Vivian, Vera, Valerie, Vanessa',
    W: 'Willow, Wren, Winter, Winona, Whitney, Willa',
    X: 'Ximena, Xiomara, Xia, Xenia, Xanthe, Xyla',
    Y: 'Yara, Yvonne, Yasmin, Yuki, Yolanda, Yvette',
    Z: 'Zoe, Zara, Zelda, Zuri, Zaria, Zahra',
  },
  neutral: {
    A: 'Avery, Alex, Ari, Angel, August, Arden',
    B: 'Bailey, Blair, Bellamy, Billie, Briar, Brooklyn',
    C: 'Casey, Cameron, Charlie, Corey, Cody, Campbell',
    D: 'Dakota, Dana, Darcy, Devon, Drew, Dylan',
    E: 'Emery, Elliot, Eden, Ellis, Emerson, Ezra',
    F: 'Frankie, Finley, Flynn, Francis, Fallon, Fortune',
    G: 'Gray, Gale, Greer, Glenn, Gentry, Gold',
    H: 'Harper, Hayden, Hollis, Hunter, Harley, Harlow',
    I: 'Indigo, Ira, Iman, Isley, Indy, Ivey',
    J: 'Jordan, Jamie, Jesse, Jules, Justice, Jay',
    K: 'Kai, Kendall, Kennedy, Kit, Kris, Kyle',
    L: 'Lane, Logan, London, Lennon, Luca, Lee',
    M: 'Morgan, Marley, Milan, Monroe, Micah, Mica',
    N: 'Noel, Noa, Navy, Nicky, North, Nile',
    O: 'Oakley, Ocean, Onyx, Ori, Ollie, Odie',
    P: 'Parker, Payton, Phoenix, Presley, Perry, Poet',
    Q: 'Quinn, Quincy, Quest, Quill, Quade, Qori',
    R: 'Riley, River, Robin, Reese, Rowan, Remy',
    S: 'Sage, Sam, Skyler, Stevie, Shiloh, Sasha',
    T: 'Taylor, Terry, Tatum, Tyler, True, Teagan',
    U: 'Uri, Umi, Uriel, Utah, Urban, Ulysses',
    V: 'Val, Vesper, Vic, Vinnie, Vale, Vega',
    W: 'Winter, Wren, Wynn, West, Winslow, Whitney',
    X: 'Xavi, Xian, Xoan, Xolani, Xinyi, Xeno',
    Y: 'Yael, Yale, Yuki, Yarrow, Yuri, Yancy',
    Z: 'Zion, Zephyr, Ziggy, Zuri, Zola, Zaire',
  },
};

export const command = {
  name: 'baby',
  description: 'Generate baby name suggestions by first letter and gender',
  type: 1,
  integration_types: [0, 1],
  contexts: [0, 1, 2],
  options: [
    {
      name: 'letter',
      description: 'The first letter for each name (A-Z)',
      type: 3,
      required: true,
      min_length: 1,
      max_length: 1,
    },
    {
      name: 'gender',
      description: 'Choose a name style',
      type: 3,
      required: true,
      choices: [
        { name: 'Boy', value: 'boy' },
        { name: 'Girl', value: 'girl' },
        { name: 'Gender-neutral', value: 'neutral' },
      ],
    },
  ],
};

function sampleNames(names) {
  const shuffled = [...names];

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }

  return shuffled.slice(0, SUGGESTION_COUNT);
}

export function handleCommand(req) {
  const options = req.body.data.options ?? [];
  const letter = options.find((option) => option.name === 'letter')?.value;
  const gender = options.find((option) => option.name === 'gender')?.value;
  const normalizedLetter = typeof letter === 'string' ? letter.trim().toUpperCase() : '';

  if (!/^[A-Z]$/.test(normalizedLetter)) {
    return {
      type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
      data: {
        flags: InteractionResponseFlags.EPHEMERAL,
        content: 'Choose one letter from A to Z.',
      },
    };
  }

  const names = Object.hasOwn(NAME_POOLS, gender)
    ? NAME_POOLS[gender][normalizedLetter]
    : undefined;

  if (!names) {
    return {
      type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
      data: {
        flags: InteractionResponseFlags.EPHEMERAL,
        content: 'Choose boy, girl, or gender-neutral names.',
      },
    };
  }

  const suggestions = sampleNames(names.split(', '));

  return {
    type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
    data: {
      content: `**${gender === 'neutral' ? 'Gender-neutral' : `${gender[0].toUpperCase()}${gender.slice(1)}`} baby names starting with ${normalizedLetter}:**\n${suggestions.map((name) => `• ${name}`).join('\n')}`,
    },
  };
}
