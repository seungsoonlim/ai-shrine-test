/* 별자리 운세 자료: 12별자리(서양 점성술) 성격 한 줄 + 날짜마다 돌려 쓰는 오늘의 문구.
   실제 천체의 움직임을 계산하지 않고, 별자리 성향을 바탕으로 날짜 씨앗으로 문구를 고르는 오락이다.
   별자리 경계 날짜는 널리 쓰는 서양 점성술 기준(양력)을 따른다. */
window.BYEOLJARI_DATA = {
  order: [
    'aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo',
    'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces',
  ],

  /* 12별자리 선 아이콘: Tabler Icons의 zodiac-aries ~ zodiac-pisces
     (MIT License, https://github.com/tabler/tabler-icons · iconify.design/tabler, 24×24 선 아이콘) */
  icons: {
    aries: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" d="M12 5a5 5 0 1 0-4 8m8 0a5 5 0 1 0-4-8m0 16V5"/>',
    taurus: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6"><path d="M6 3a6 6 0 0 0 12 0"/><path d="M6 15a6 6 0 1 0 12 0a6 6 0 1 0-12 0"/></g>',
    gemini: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" d="M3 3a21 21 0 0 0 18 0M3 21a21 21 0 0 1 18 0M7 4.5v15m10-15v15"/>',
    cancer: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6"><path d="M3 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0m12 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0"/><path d="M3 12a10 6.5 0 0 1 14-6.5m4 6.5a10 6.5 0 0 1-14 6.5"/></g>',
    leo: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6"><path d="M13 17a4 4 0 1 0 8 0M3 16a3 3 0 1 0 6 0a3 3 0 1 0-6 0m4-9a4 4 0 1 0 8 0a4 4 0 1 0-8 0"/><path d="M7 7c0 3 2 5 2 9m6-9c0 4-2 6-2 10"/></g>',
    virgo: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6"><path d="M3 4a2 2 0 0 1 2 2v9m0-9a2 2 0 0 1 4 0v9m0-9a2 2 0 0 1 4 0v10a7 5 0 0 0 7 5"/><path d="M12 21a7 5 0 0 0 7-5v-2a3 3 0 0 0-6 0"/></g>',
    libra: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" d="M5 20h14M5 17h5v-.3a7 7 0 1 1 4 0v.3h5"/>',
    scorpio: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" d="M3 4a2 2 0 0 1 2 2v9m0-9a2 2 0 0 1 4 0v9m0-9a2 2 0 0 1 4 0v10a3 3 0 0 0 3 3h5l-3-3m0 6l3-3"/>',
    sagittarius: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" d="M4 20L20 4m-7 0h7v7M6.5 12.5l5 5"/>',
    capricorn: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" d="M4 4a3 3 0 0 1 3 3v9m0-9a3 3 0 0 1 6 0v11a3 3 0 0 1-3 3m3-4a3 3 0 1 0 6 0a3 3 0 1 0-6 0"/>',
    aquarius: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" d="m3 10l3-3l3 3l3-3l3 3l3-3l3 3M3 17l3-3l3 3l3-3l3 3l3-3l3 3"/>',
    pisces: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" d="M5 3a21 21 0 0 1 0 18M19 3a21 21 0 0 0 0 18M5 12h14"/>',
  },

  signs: {
    aries: { name: '양자리', period: '3월 21일 ~ 4월 19일', element: '불', trait: '먼저 뛰어들어 길을 여는 추진력이 있어요' },
    taurus: { name: '황소자리', period: '4월 20일 ~ 5월 20일', element: '흙', trait: '천천히 그러나 단단하게 쌓아 올려요' },
    gemini: { name: '쌍둥이자리', period: '5월 21일 ~ 6월 21일', element: '공기', trait: '궁금한 게 많고 말과 생각이 빨라요' },
    cancer: { name: '게자리', period: '6월 22일 ~ 7월 22일', element: '물', trait: '마음이 여리고 곁을 잘 챙겨요' },
    leo: { name: '사자자리', period: '7월 23일 ~ 8월 22일', element: '불', trait: '당당하고 곁을 밝히는 기운이 있어요' },
    virgo: { name: '처녀자리', period: '8월 23일 ~ 9월 22일', element: '흙', trait: '꼼꼼하고 맡은 일을 제대로 해내요' },
    libra: { name: '천칭자리', period: '9월 23일 ~ 10월 23일', element: '공기', trait: '균형을 잘 맞추고 분위기를 부드럽게 해요' },
    scorpio: { name: '전갈자리', period: '10월 24일 ~ 11월 22일', element: '물', trait: '깊이 살피고 한번 마음먹으면 끝까지 가요' },
    sagittarius: { name: '사수자리', period: '11월 23일 ~ 12월 21일', element: '불', trait: '멀리 보고 자유롭게 뻗어 나가요' },
    capricorn: { name: '염소자리', period: '12월 22일 ~ 1월 19일', element: '흙', trait: '목표를 세우면 묵묵히 올라가요' },
    aquarius: { name: '물병자리', period: '1월 20일 ~ 2월 18일', element: '공기', trait: '남과 다른 생각으로 새 길을 봐요' },
    pisces: { name: '물고기자리', period: '2월 19일 ~ 3월 20일', element: '물', trait: '상상이 풍부하고 마음이 넓어요' },
  },

  /* 기운 세 갈래: 날짜와 별자리 순서로 골라 매일 바뀌게 한다 */
  tones: {
    good: {
      label: '좋은 기운', className: 'good',
      lead: [
        '기운이 밝게 열리는 날이에요',
        '하던 일이 술술 풀리는 날이에요',
        '먼저 움직이면 답이 오는 날이에요',
        '사람과 기운이 잘 통하는 날이에요',
        '작은 용기가 좋은 결과로 이어져요',
      ],
      flow: [
        '마음먹은 일 하나를 오늘 시작하면 흐름이 붙어요.',
        '평소보다 말이 잘 통하고 생각이 잘 풀려요.',
        '기다리던 소식이나 반가운 연락이 올 수 있어요.',
        '작은 도움을 건네면 더 큰 기운으로 돌아와요.',
        '망설이던 일에 첫걸음을 떼기 좋은 날이에요.',
      ],
      work: [
        '집중이 잘 되니 미뤄 둔 일을 하나 끝내기 좋아요.',
        '아이디어를 메모해 두면 나중에 큰 씨앗이 돼요.',
        '동료나 친구와 머리를 맞대면 답이 빨리 보여요.',
        '발표나 면담처럼 나서는 자리에서 기운이 살아요.',
        '우선순위 하나만 잡아도 성과가 남는 날이에요.',
      ],
      people: [
        '먼저 웃어 주면 상대도 마음을 열어요.',
        '고맙다는 말을 아끼지 않으면 사이가 더 가까워져요.',
        '오래 연락 못 한 사람에게 안부를 전하기 좋아요.',
        '모임에서 맞장구를 잘 쳐 주면 분위기가 좋아요.',
        '솔직하게 말해도 오해 없이 통하는 날이에요.',
      ],
      money: [
        '작은 지출을 아끼면 생각보다 넉넉해져요.',
        '계획해 둔 저축이나 적금을 챙기기 좋아요.',
        '값어치를 따져 보고 쓰면 만족스러운 소비가 돼요.',
        '작은 보상 하나는 기분 좋게 써도 괜찮아요.',
        '뜻밖의 작은 이득이나 할인을 만날 수 있어요.',
      ],
      tip: [
        '먼저 움직이면 길이 보여요.',
        '작은 친절이 오늘의 행운을 불러요.',
        '하고 싶던 일 하나를 오늘 시작해 보세요.',
        '웃는 얼굴이 오늘의 열쇠예요.',
        '좋은 생각은 바로 적어 두세요.',
      ],
    },

    mid: {
      label: '무난한 하루', className: 'mid',
      lead: [
        '잔잔하게 흐르는 날이에요',
        '평소 페이스대로 가면 되는 날이에요',
        '하던 일을 이어 가기 좋은 날이에요',
        '무리 없이 하루가 지나가는 날이에요',
        '내 리듬을 지키면 편한 날이에요',
      ],
      flow: [
        '새 일을 벌이기보다 마무리에 힘을 주면 편해요.',
        '서두르지 않고 하던 일을 이어 가면 무난해요.',
        '오늘 할 일 세 가지를 정해 두면 마음이 놓여요.',
        '큰 변화 없이도 할 몫은 차근차근 해내요.',
        '남의 속도에 맞추기보다 내 리듬을 지켜요.',
      ],
      work: [
        '새 일보다 하던 일을 정리하는 데 편해요.',
        '작은 마무리를 하나 끝내면 뿌듯함이 남아요.',
        '모르는 일은 혼자 붙잡지 말고 물어보면 빨라요.',
        '일은 무리하지 않는 선에서 깔끔히 마무리해요.',
        '메모를 한 줄 남겨 두면 나중에 편해요.',
      ],
      people: [
        '평소처럼 인사하고 웃으면 관계가 편안해요.',
        '상대 말을 끝까지 들어 주면 사이가 부드러워져요.',
        '짧은 연락 한 통이 서로를 반갑게 해요.',
        '약속 시간을 조금 일찍 지키면 여유가 생겨요.',
        '가까운 사람과 편하게 이야기 나누기 좋아요.',
      ],
      money: [
        '예정에 없던 지출은 한 번 더 생각하고 지나가요.',
        '평소 쓰던 대로만 써도 괜찮아요.',
        '정기 결제를 한 번 들여다보면 작은 돈을 아껴요.',
        '작은 아낌 하나가 내일의 여유가 돼요.',
        '충동적으로 사기보다 하루 뒤에 다시 봐요.',
      ],
      tip: [
        '평소처럼만 하면 충분해요.',
        '하나씩 차근차근 하면 돼요.',
        '잔잔한 날일수록 쉬어 가요.',
        '작은 마무리 하나가 오늘의 몫이에요.',
        '서두르지 않아도 괜찮아요.',
      ],
    },

    care: {
      label: '살짝 조심', className: 'care',
      lead: [
        '한 박자 쉬어 가면 편한 날이에요',
        '작은 일이 크게 느껴질 수 있어요',
        '서두르면 어긋나기 쉬운 날이에요',
        '말 한마디를 다듬으면 편해지는 날이에요',
        '내 몫부터 정리하면 마음이 놓이는 날이에요',
      ],
      flow: [
        '급한 결정은 미루고 확인을 한 번 더 하는 게 좋아요.',
        '신경 쓰이는 일은 적어 두고 하나씩만 처리해요.',
        '감정이 앞서기 쉬우니 한 박자 쉬었다 말해요.',
        '계획이 틀어져도 당황하지 말고 다시 짜면 괜찮아요.',
        '남의 일에 끌려가기보다 내 몫부터 챙겨요.',
      ],
      work: [
        '서류와 약속을 평소보다 꼼꼼히 확인해요.',
        '바쁠수록 순서를 적어 두면 실수가 줄어요.',
        '혼자 처리할 일은 붙잡고, 맡길 일은 맡겨요.',
        '일이 몰리면 우선순위 세 개만 골라 해요.',
        '작은 실수를 줄이려면 한 번 더 검토해요.',
      ],
      people: [
        '말이 날카롭게 들리지 않게 부드럽게 말해요.',
        '서운한 일은 그 자리에서 쏟아내기보다 나중에 이야기해요.',
        '상대의 사정을 한 번 생각하고 말을 건네요.',
        '가까운 사이일수록 말투를 더 다듬어요.',
        '오해가 생기면 짧게라도 직접 풀어요.',
      ],
      money: [
        '충동구매와 즉흥 지출은 오늘만 참아 보세요.',
        '큰 결제는 하루 재고 나서 결정해요.',
        '결제 내역과 구독을 한 번 점검해요.',
        '빌려주고 빌리는 이야기는 적어 두고 정해요.',
        '급하게 돈을 옮기기보다 오늘은 그대로 둬요.',
      ],
      tip: [
        '급할수록 천천히 가요.',
        '오늘은 확인 한 번이 최고의 운이에요.',
        '한 박자 쉬면 마음이 편해져요.',
        '말 한 번 더 다듬어요.',
        '무리하지 않으면 충분해요.',
      ],
    },
  },
};
