/*
 * pairs.js: where the translation models are, for the engine of js/translator.js.
 *
 * They are Mozilla's Firefox Translations models (MPL-2.0). Mozilla's own file
 * server answers Firefox only, so they come from two public copies on Hugging
 * Face: a compressed one (`zip`, smaller downloads) and a plain one (`raw`).
 * Eight directions are enough for the five languages: between two others the
 * engine goes through English. The fingerprints are those of Mozilla's own list, taken on 2026-12-24,
 * and js/models.js accepts nothing else.
 */
(function (MP) {
  'use strict';

  MP.PAIRS = {
    zip: 'https://huggingface.co/rjwittams/firefox-translations-models/resolve/e7a627fed160d6cfd29b387fda1a6372802b2a6f/models/',
    raw: 'https://huggingface.co/seungduk/bergamot-translation-models/resolve/04f683efab044e5679099c73099dbef92e778dde/main-workspace/translations-models/',
    /** Direction → `folder` in the compressed copy, and its files: [name, name in the plain copy, bytes, SHA-256 (base64), bytes in the compressed copy]. */
    list: {
      'ja>en': { folder: 'ja-en/cjk_icu_base_U4VUAW3STh-bF0Sr-dX69g/exported', files: [['model.jaen.intgemm.alphas.bin', '48d2ba29-c156-44b6-be26-d7ae1192a01b.bin', 59504955, 'qb+ABnm7pXBSDhFh17T7/LlXrdMso1gSE0rdhWiXUq0=', 43084737], ['lex.50.50.jaen.s2t.bin', '3531750e-147d-444f-b75f-dd077904aaa8.bin', 9346816, 'j4WKcvy6pHbFgld7BNb1+J1kXSM1sLSnlMJwbUsfdf8=', 4819431], ['vocab.jaen.spm', 'ca178452-791a-489e-ba83-b90b9bfe6665.spm', 1443222, 'XLIXdYuuBYd7s/DC9hLk58HkywPBDbEfSkcJjXrmKRk=', 746616]] },
      'ko>en': { folder: 'ko-en/cjk_icu_base_BnKgBdd0Rzq87oUYN3L9-A/exported', files: [['model.koen.intgemm.alphas.bin', 'df186f1f-866e-4a67-af59-6470c3677938.bin', 59504955, 'HJAtb3qNfj7+b/T31JYKNplXvKTOLOSm6FcsIx1SUJA=', 43140465], ['lex.50.50.koen.s2t.bin', '9256bedc-fb5d-4a9c-8a20-476fc246a7cb.bin', 8617080, 'RxzZgMS6CMJAJG+TYfZOtdYnhIoTW1cx1mX576oeJq4=', 4380580], ['vocab.koen.spm', 'b82773e2-0043-4160-86de-310155d111fb.spm', 1410063, 'HHK3QKt5PNw6jxaRPda06AbHdCEHfdLYXt63vjhBhZg=', 706864]] },
      'zh>en': { folder: 'zh-en/cjk_icu_base_LQeOIbF7Sbq3XA8lsRPotw/exported', files: [['model.zhen.intgemm.alphas.bin', '052699bf-6f88-4c74-bb14-e49a943b4f59.bin', 59504955, 'NTVEKWLsj0pVPMGbIGvvysaJ7pzdrqRPqR4hUn/DCsI=', 44369188], ['lex.50.50.zhen.s2t.bin', '645c720c-6920-470d-9bb7-3f9a6b0a9cae.bin', 9220016, 'zcrTWS3CvEZ2w0xNNyA/dknumJGVzwg8u2Dx6gEfl2s=', 4824122], ['vocab.zhen.spm', '88a4925d-ff4a-4c76-8813-95e2ac600b14.spm', 1359697, '3/WUMYq32Le2C4RKuY6+a5Mq6ARfqxUjVATHh3FZZbM=', 738862]] },
      'ar>en': { folder: 'ar-en/retrain_base-memory_X9fDxFreTOCslPKzb1CXTg/exported', files: [['model.aren.intgemm.alphas.bin', 'd66f948a-452f-45d4-adc1-e9cb9acb8766.bin', 31561787, 'e3rwKC3F9NiAW5opjC+oKJZ+PwnKEPGULr7qCyz8Evo=', 23224456], ['lex.50.50.aren.s2t.bin', '856e509e-56c6-4b05-ab20-acd66650eaf0.bin', 4627200, 'S0XxTb6kDTaAk6E1Y/wcpIRX7nDBKRyCsgbzuv8hAIE=', 2259861], ['vocab.aren.spm', '2dc6ab68-1f3e-4149-9c7c-d3dc1e6f70c3.spm', 860035, 'UbTuP4KNEAFUZFI9C09abAhrCyqb3nFqWBABz2wmA2Y=', 416700]] },
      'en>ar': { folder: 'en-ar/retrain_base-memory_G3CmhwG_TZext3cys-udHg/exported', files: [['model.enar.intgemm.alphas.bin', 'e282aa49-a77e-466e-b1b7-f98f34a9ea58.bin', 31561787, 'rmWdcEX8Ll1rpQWDWGpdlO5DWNksAZhH43tXoOYn+qg=', 22857819], ['lex.50.50.enar.s2t.bin', 'd821aec4-485b-4747-b643-6e63cda5117d.bin', 3139692, 'K3GUgXxd2SJcqQwNkIzJLh1tH0ViV4Gl/rA3rFaNamE=', 1639219], ['vocab.enar.spm', '793d9667-7929-4375-855d-96bbed2f113d.spm', 863591, 'jZPFSqXiBExBbsaAtf+a8CJ71phSFmbosaHqGwQfuug=', 418930]] },
      'en>ja': { folder: 'en-ja/llmaat_finetune10M_qe8_f2_ApiGGQIwTKuF9i_k3n9Q2Q/exported', files: [['model.enja.intgemm.alphas.bin', '4e19636e-4644-4072-8a05-9ef695d4a3ae.bin', 43849787, 'Wa5ln5u2Pk+B9HT+PAPT9EmUNLX553n6t8EqRfMf1WI=', 33052218], ['lex.50.50.enja.s2t.bin', '87258444-8fac-4d3c-a175-9275e9d10ffa.bin', 4128360, '7ft+tHuYomibgEqzYUwxsk8SV6pUsRVNo9heGugVLZ8=', 2341409], ['srcvocab.enja.spm', 'cdea5422-fe0d-4941-a653-ca090423e8f8.spm', 796275, 'lwyY0XT8AeAzn7q79Frzakvj8m+BnsGl6hGJ9x4JGIk=', 404352], ['trgvocab.enja.spm', '5c1a663f-5736-4100-b681-c6737fe79cb5.spm', 827144, 'Oz2fjzoDTZjQpHbxeU+nnAHk6YqWfOtnd6ZrotA+weE=', 431278]] },
      'en>ko': { folder: 'en-ko/cjk_hplt2_Fzrv_XPwTs6KVNkktUeuOA/exported', files: [['model.enko.intgemm.alphas.bin', '4041be52-9e75-41f1-9d4f-04801f112553.bin', 59504955, 'HDEKebYbiCSy6yawRdsEPZJyLz5m6gaZj3yJ9I2p9rw=', 45488445], ['lex.50.50.enko.s2t.bin', 'f8a94a6b-264c-4c06-8016-2b57364fbd90.bin', 6676356, 'dzQmWCLOMVxyM0rVOOaYqzkAq46PBL1Ddo0K7K1rbfc=', 3697379], ['vocab.enko.spm', '2143a895-2f68-4f00-8ebc-40c9563f304d.spm', 1406926, 'cJvw5CU0Xg6SzkHthDSKEpaiEHySvbZiRARFD/7L0fk=', 706904]] },
      'en>zh': { folder: 'en-zh/llmaat_finetune10M_qe8_f2_ByQcSxGXQRqGi-UTxYE43g/exported', files: [['model.enzh.intgemm.alphas.bin', 'a7ff7d5e-e67e-406c-a34b-a7edea35b10e.bin', 43849787, 'TlrMwUE3NWXdyPoVZbzqqNDDSCqCyrgTHHGevMbCFXw=', 33375922], ['lex.50.50.enzh.s2t.bin', 'da8fccc0-31df-4665-9703-96d36606e019.bin', 6506248, 'Sl5YJ3iAYPHXGKgTK2lECSk4dRSgRXlum3f5NdtowFU=', 2536039], ['srcvocab.enzh.spm', 'ea98c52c-58dc-45d5-af23-38f2b029d020.spm', 806952, 'vZtlUErMbZcm3Sgffe/CrbfCwi0GiP4vhGl94lGXyMU=', 407784], ['trgvocab.enzh.spm', 'bddbda68-d4d2-4317-a0a1-119caa47525e.spm', 772004, 're1pk8NuRAKE0RzsP2uK75wOQxiKdy2AvjQqcTrfIj0=', 425748]] },
    },
  };
})((window.MP = window.MP || {}));
